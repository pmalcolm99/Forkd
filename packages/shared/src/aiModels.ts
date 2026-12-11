/**
 * The Claude model used when the operator hasn't picked one in Admin → AI.
 * Every Claude call site and the config default read this one constant so they
 * can't drift apart.
 */
export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";

/**
 * The parts of an Anthropic `Message` we read. Typed structurally so this
 * package doesn't need the SDK as a dependency.
 */
export interface ClaudeMessageLike {
  stop_reason: string | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
}

export type ClaudeTextResult =
  { ok: true; text: string; truncated: boolean } | { ok: false; reason: "refusal" | "no_text" };

/**
 * Pull the answer text out of a Claude response.
 *
 * Current models think before answering, so the first content block is often a
 * `thinking` block — never assume `content[0]` is the text. A `refusal` stop
 * reason means the model declined and there is no usable answer.
 */
export function extractClaudeText(message: ClaudeMessageLike): ClaudeTextResult {
  if (message.stop_reason === "refusal") return { ok: false, reason: "refusal" };
  const text = message.content
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");
  if (!text.trim()) return { ok: false, reason: "no_text" };
  return { ok: true, text, truncated: message.stop_reason === "max_tokens" };
}
