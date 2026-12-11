import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { db as dbType } from "@forkd/db";
import { DEFAULT_CLAUDE_MODEL, logger } from "@forkd/shared";
import { getDecryptedConfigValue } from "../config/read";

/**
 * Talks to the Anthropic Models API (GET /v1/models) for the Admin → AI page:
 * listing the models this API key can use, and testing the key + saved model.
 * Neither call generates tokens, so they cost nothing.
 */

const REQUEST_TIMEOUT_MS = 15_000;

// Validate what comes back before it reaches the browser (trust boundary).
const modelInfoSchema = z.object({
  id: z.string().min(1).max(200),
  display_name: z.string().max(200).nullish(),
  created_at: z.string().nullish(),
});

export type ClaudeModelOption = { id: string; displayName: string; createdAt: string | null };

export type ListClaudeModelsResult =
  | { status: "ok"; models: ClaudeModelOption[] }
  | { status: "not_configured" }
  | { status: "error"; error: string };

function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "Invalid API key";
  if (err instanceof Anthropic.PermissionDeniedError) return "API key lacks permission";
  if (err instanceof Anthropic.RateLimitError) return "Rate limited — try again in a minute";
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "Request timed out";
  if (err instanceof Anthropic.APIConnectionError) return "Connection failed";
  if (err instanceof Anthropic.APIError) return `API returned ${err.status ?? "an error"}`;
  return "Unexpected error";
}

function makeClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, timeout: REQUEST_TIMEOUT_MS, maxRetries: 1 });
}

/** Every model the configured key can use, newest first. */
export async function listClaudeModels(db: typeof dbType): Promise<ListClaudeModelsResult> {
  const apiKey = await getDecryptedConfigValue("ai.claude.api_key", db);
  if (!apiKey) return { status: "not_configured" };

  try {
    const client = makeClient(apiKey);
    const models: ClaudeModelOption[] = [];
    // The SDK auto-paginates when iterated.
    for await (const raw of client.models.list({ limit: 100 })) {
      const parsed = modelInfoSchema.safeParse(raw);
      if (!parsed.success) continue;
      models.push({
        id: parsed.data.id,
        displayName: parsed.data.display_name || parsed.data.id,
        createdAt: parsed.data.created_at ?? null,
      });
      if (models.length >= 500) break; // defensive cap
    }
    models.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    return { status: "ok", models };
  } catch (err) {
    logger.warn(
      { event: "claude_models_list_failed", error: describeError(err) },
      "Listing Claude models failed"
    );
    return { status: "error", error: describeError(err) };
  }
}

/** Checks the key works and that the saved model is available to it. */
export async function testClaudeConnection(
  db: typeof dbType
): Promise<{ ok: true } | { ok: false; error: string }> {
  const apiKey = await getDecryptedConfigValue("ai.claude.api_key", db);
  if (!apiKey) return { ok: false, error: "API key not configured" };
  const model = (await getDecryptedConfigValue("ai.claude.model", db)) ?? DEFAULT_CLAUDE_MODEL;

  try {
    await makeClient(apiKey).models.retrieve(model);
    return { ok: true };
  } catch (err) {
    if (err instanceof Anthropic.NotFoundError) {
      return { ok: false, error: `Model "${model}" isn't available to this API key` };
    }
    return { ok: false, error: describeError(err) };
  }
}
