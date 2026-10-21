import { Worker } from "bullmq";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { db, importJobs, restaurants } from "@forkd/db";
import { z } from "zod";
import {
  countryCodeEnum,
  importDraftSchema,
  logger,
  usStateEnum,
  type ImportDraft,
} from "@forkd/shared";
import { getRedisOptions } from "./redis";
import type { ImportJobData } from "./queue";
import { scrapePost } from "./pipeline/scraper";
import { downloadVideo } from "./pipeline/downloader";
import { extractAudio } from "./pipeline/audioExtractor";
import { transcribeAudio } from "./pipeline/transcriber";
import { extractRestaurantInfo } from "./pipeline/extractorAi";
import { confirmWithGooglePlaces } from "./pipeline/confirmer";

async function setStatus(
  jobId: string,
  status: (typeof importJobs.$inferInsert)["status"],
  step: string,
  extra?: {
    errorMessage?: string;
    restaurantId?: string;
    draft?: ImportDraft;
    completedAt?: Date;
  }
): Promise<void> {
  await db
    .update(importJobs)
    .set({ status, step, updatedAt: new Date(), ...extra })
    .where(eq(importJobs.id, jobId))
    .catch((err) => logger.error({ err, jobId }, "Failed to update import_jobs status"));
}

async function processImport(data: ImportJobData): Promise<void> {
  const { jobId, sourceUrl } = data;
  const maxSecs = parseInt(process.env.VIDEO_MAX_LENGTH_SECONDS ?? "120", 10);
  const videoEnabled = process.env.VIDEO_PARSING_ENABLED !== "false";

  const tmpDir = await mkdtemp(path.join(tmpdir(), "forkd-import-"));
  try {
    // ── Scrape ───────────────────────────────────────────────────────────────
    await setStatus(jobId, "downloading", "Scraping post...");
    const { title, bodyText } = await scrapePost(sourceUrl);

    // ── Download ─────────────────────────────────────────────────────────────
    let videoPath: string | null = null;
    if (videoEnabled) {
      try {
        videoPath = await downloadVideo(sourceUrl, tmpDir, maxSecs);
      } catch (err) {
        logger.warn({ err, jobId }, "Video download failed, proceeding without video");
      }
    }

    // ── Transcribe ───────────────────────────────────────────────────────────
    let transcript = "";
    if (videoPath) {
      await setStatus(jobId, "transcribing", "Transcribing audio...");
      const audioPath = await extractAudio(videoPath, tmpDir);
      transcript = await transcribeAudio(audioPath, db);
    }

    // ── AI extraction ────────────────────────────────────────────────────────
    await setStatus(jobId, "extracting", "Extracting restaurant info...");
    const postText = [title, bodyText].filter(Boolean).join("\n\n");
    const extracted = await extractRestaurantInfo(postText, transcript, db);

    // ── Google Places confirmation (best-effort) ──────────────────────────────
    const query = [extracted.name, extracted.address, extracted.state].filter(Boolean).join(" ");
    const confirmed = await confirmWithGooglePlaces(query, db);

    // ── Duplicate check — skip insert if a live (non-deleted) row exists ────────
    if (confirmed?.placeId) {
      const [existing] = await db
        .select({ id: restaurants.id })
        .from(restaurants)
        .where(and(eq(restaurants.googlePlaceId, confirmed.placeId), isNull(restaurants.deletedAt)))
        .limit(1);

      if (existing) {
        await setStatus(jobId, "duplicate_found", "Already in your list", {
          restaurantId: existing.id,
          completedAt: new Date(),
        });
        logger.info(
          { jobId, existingId: existing.id },
          "Import duplicate — restaurant already exists"
        );
        return;
      }
    }

    // ── Build the Add-form draft ─────────────────────────────────────────────
    // The import does not create the restaurant. The user reviews this draft on
    // the regular "Add restaurant" page, which saves via restaurants.create —
    // the same path as a manual add (Place Details, opening hours, photos).
    // Prefer Google-confirmed region; fall back to the AI extraction.
    const country =
      countryCodeEnum.safeParse(confirmed?.countryCode ?? extracted.country).data ?? "US";
    const state =
      country === "US"
        ? (usStateEnum.safeParse(confirmed?.stateCode ?? extracted.state).data ?? null)
        : null;
    const address =
      confirmed?.formattedAddress ??
      (extracted.address || [state, country].filter(Boolean).join(", "));

    const draft: ImportDraft = {
      name: (confirmed?.name ?? extracted.name).slice(0, 200),
      address: address.slice(0, 500),
      country,
      state,
      description: extracted.description ? extracted.description.slice(0, 2000) : null,
      cuisine: extracted.cuisine ? extracted.cuisine.slice(0, 100) : null,
      website: z.string().url().safeParse(confirmed?.website).data ?? null,
      googlePlaceId: confirmed?.placeId ?? null,
      googleRating: confirmed?.rating ?? null,
      latitude: confirmed?.latitude ?? null,
      longitude: confirmed?.longitude ?? null,
      socialUrl: sourceUrl,
    };

    // Validate here so a bad draft fails the job with a clear message instead of
    // silently reaching the form as null.
    const checked = importDraftSchema.safeParse(draft);
    if (!checked.success) throw new Error("Could not build restaurant details from this post");

    await setStatus(jobId, "completed", "Done", { draft: checked.data, completedAt: new Date() });

    logger.info({ jobId }, "Import job completed — draft ready for review");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, jobId }, "Import job failed");
    await setStatus(jobId, "failed", "Failed", {
      errorMessage: msg,
      completedAt: new Date(),
    });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function checkChromeReachability(): Promise<void> {
  const endpoint = process.env.CHROME_CDP_ENDPOINT;
  if (!endpoint) {
    logger.warn("CHROME_CDP_ENDPOINT is not set — scraper will fail on first job");
    return;
  }
  try {
    // Chrome's DevTools HTTP endpoint rejects non-localhost Host headers (DNS-rebinding
    // protection). Neither fetch nor undici allows overriding Host; node:http does.
    const { hostname, port } = new URL(endpoint);
    const info = await new Promise<{ Browser?: string }>((resolve, reject) => {
      const req = http.request(
        {
          hostname,
          port: parseInt(port || "80", 10),
          path: "/json/version",
          headers: { Host: "localhost" },
        },
        (res) => {
          let raw = "";
          res.on("data", (chunk: Buffer) => (raw += chunk.toString()));
          res.on("end", () => {
            if (res.statusCode !== 200) reject(new Error(`status ${res.statusCode}`));
            else resolve(JSON.parse(raw) as { Browser?: string });
          });
        }
      );
      req.on("error", reject);
      req.end();
    });
    logger.info({ browser: info.Browser ?? "unknown" }, "Chrome reachable");
  } catch (err) {
    logger.warn(
      { err, endpoint },
      "Chrome unreachable at startup — scraper will fail on first job"
    );
  }
}

export function startImportWorker(): void {
  const worker = new Worker<ImportJobData>("import", (job) => processImport(job.data), {
    connection: getRedisOptions(),
    concurrency: 2,
    stalledInterval: 30_000,
    maxStalledCount: 1,
  });

  worker.on("failed", (job, err) => {
    logger.error({ jobId: job?.data.jobId, err }, "BullMQ worker reported job failure");
  });

  logger.info("Import worker started");
  void checkChromeReachability();
}

// Backup/restore worker lives here too so instrumentation.ts can start everything
// from the single "@forkd/queue/worker" entrypoint.
export { startBackupWorker } from "./backupWorker";
export { startReceiptWorker } from "./receiptWorker";
