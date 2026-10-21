import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { db as dbType } from "@forkd/db";
import { restaurantPhotos, recordApiUsage } from "@forkd/db";
import {
  PHOTO_FULL_MAX,
  PHOTO_FULL_QUALITY,
  PHOTO_THUMB_QUALITY,
  PHOTO_THUMB_SIZE,
  photoStoragePath,
  photoThumbStoragePath,
} from "@forkd/shared";
import { logger } from "@forkd/shared";
import type { GooglePhotoCandidate } from "./google-places";

const PHOTOS_BASE = "https://places.googleapis.com/v1";

function getUploadsDir(): string {
  return process.env.UPLOADS_DIR ?? "/app/uploads";
}

// How many photos a listing should have before we stop pulling from Google.
export const DEFAULT_PHOTO_TARGET = 5;

export type ExistingPhotoState = {
  // All photos on the restaurant, user uploads included.
  totalCount: number;
  // source_ref of stored Google photos (duplicates allowed — two photos can share a ref).
  storedRefs: string[];
  // Google photos stored before source_ref existed (ref unknown).
  legacyGoogleCount: number;
};

/**
 * Decide which Google photos to download so the listing reaches `target` photos.
 *
 * - Nothing is fetched once the restaurant has `target` photos of any source.
 * - Candidates matching a stored ref are skipped. Refs are matched as a multiset,
 *   so if two distinct Google photos share a fingerprint and only one is stored,
 *   the other is still eligible.
 * - Legacy Google photos (no ref) were always downloaded in Google's order from
 *   the first photo, so that many leading candidates are skipped.
 */
export function selectGooglePhotosToFetch(
  candidates: GooglePhotoCandidate[],
  existing: ExistingPhotoState,
  target: number = DEFAULT_PHOTO_TARGET
): GooglePhotoCandidate[] {
  const needed = target - existing.totalCount;
  if (needed <= 0) return [];

  const remainingRefs = new Map<string, number>();
  for (const ref of existing.storedRefs) {
    remainingRefs.set(ref, (remainingRefs.get(ref) ?? 0) + 1);
  }
  const unseen = candidates.filter((c) => {
    const n = remainingRefs.get(c.ref) ?? 0;
    if (n === 0) return true;
    remainingRefs.set(c.ref, n - 1);
    return false;
  });

  return unseen.slice(existing.legacyGoogleCount).slice(0, needed);
}

export async function fetchAndStoreGooglePhoto(
  photo: GooglePhotoCandidate,
  apiKey: string,
  restaurantId: string,
  db: typeof dbType
): Promise<void> {
  const url = `${PHOTOS_BASE}/${photo.name}/media?maxHeightPx=1600&key=${apiKey}`;
  const resp = await fetch(url, { redirect: "follow" });
  void recordApiUsage(db, "photo").catch(() => {});
  if (!resp.ok) throw new Error(`Google Places photo fetch returned ${resp.status}`);

  const buf = Buffer.from(await resp.arrayBuffer());
  const base = sharp(buf).rotate();

  const [fullRes, thumbBuf] = await Promise.all([
    base
      .clone()
      .resize(PHOTO_FULL_MAX, PHOTO_FULL_MAX, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: PHOTO_FULL_QUALITY })
      .toBuffer({ resolveWithObject: true }),
    base
      .clone()
      .resize(PHOTO_THUMB_SIZE, PHOTO_THUMB_SIZE, { fit: "cover", position: "centre" })
      .webp({ quality: PHOTO_THUMB_QUALITY })
      .toBuffer(),
  ]);

  const photoId = randomUUID();
  const uploadsDir = getUploadsDir();
  const dir = path.join(uploadsDir, "restaurants", restaurantId);
  await fs.mkdir(dir, { recursive: true });

  await Promise.all([
    fs.writeFile(path.join(uploadsDir, photoStoragePath(restaurantId, photoId)), fullRes.data),
    fs.writeFile(path.join(uploadsDir, photoThumbStoragePath(restaurantId, photoId)), thumbBuf),
  ]);

  await db.insert(restaurantPhotos).values({
    id: photoId,
    restaurantId,
    uploadedByUserId: null,
    filePath: photoStoragePath(restaurantId, photoId),
    thumbPath: photoThumbStoragePath(restaurantId, photoId),
    width: fullRes.info.width,
    height: fullRes.info.height,
    byteSize: fullRes.data.length,
    source: "google_places",
    sourceRef: photo.ref,
    // Encoded with the current standard → excluded from the bulk optimizer.
    optimizedAt: new Date(),
  });

  logger.info({ restaurantId, photoId }, "Google Places photo stored");
}
