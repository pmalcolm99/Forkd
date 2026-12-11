import { describe, expect, it } from "vitest";
import { extractClaudeText } from "./aiModels";

describe("extractClaudeText", () => {
  it("skips a leading thinking block", () => {
    expect(
      extractClaudeText({
        stop_reason: "end_turn",
        content: [
          { type: "thinking", text: undefined },
          { type: "text", text: '{"a":1}' },
        ],
      })
    ).toEqual({ ok: true, text: '{"a":1}', truncated: false });
  });

  it("joins multiple text blocks", () => {
    const r = extractClaudeText({
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "ab" },
        { type: "text", text: "cd" },
      ],
    });
    expect(r).toEqual({ ok: true, text: "abcd", truncated: false });
  });

  it("reports a refusal", () => {
    expect(
      extractClaudeText({ stop_reason: "refusal", content: [{ type: "text", text: "no" }] })
    ).toEqual({ ok: false, reason: "refusal" });
  });

  it("reports a response with no text", () => {
    expect(extractClaudeText({ stop_reason: "end_turn", content: [{ type: "thinking" }] })).toEqual(
      { ok: false, reason: "no_text" }
    );
  });

  it("flags truncation at max_tokens", () => {
    expect(
      extractClaudeText({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] })
    ).toEqual({ ok: true, text: "{", truncated: true });
  });
});
