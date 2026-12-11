import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCreate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  // A regular function, not an arrow: the code calls `new Anthropic()`.
  default: vi.fn().mockImplementation(function () {
    return { messages: { create: mockCreate } };
  }),
}));

vi.mock("@forkd/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@forkd/db")>()),
  getDecryptedConfigValue: vi.fn((key: string) =>
    Promise.resolve(key === "ai.claude.api_key" ? "sk-test" : null)
  ),
}));

const { extractRestaurantInfo } = await import("./pipeline/extractorAi");

const validJson = JSON.stringify({
  name: "Joe's Pizza",
  address: "123 Main St",
  country: "US",
  state: "NY",
  cuisine: "Italian",
  description: "Classic slices.",
  confidence: "high",
});

describe("extractRestaurantInfo (Claude call)", () => {
  beforeEach(() => mockCreate.mockReset());

  it("reads the text block when a thinking block comes first", async () => {
    mockCreate.mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "text", text: validJson },
      ],
    });
    const r = await extractRestaurantInfo("post", "", {} as never);
    expect(r.name).toBe("Joe's Pizza");
  });

  it("uses the default model with thinking headroom and no sampling params", async () => {
    mockCreate.mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [{ type: "text", text: validJson }],
    });
    await extractRestaurantInfo("post", "", {} as never);
    const params = mockCreate.mock.calls[0]![0] as Record<string, unknown>;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.max_tokens).toBeGreaterThanOrEqual(8000);
    expect(params).not.toHaveProperty("temperature");
  });

  it("throws a clear error on refusal", async () => {
    mockCreate.mockResolvedValueOnce({ stop_reason: "refusal", content: [] });
    await expect(extractRestaurantInfo("post", "", {} as never)).rejects.toThrow(
      "Claude declined to read this post"
    );
  });
});
