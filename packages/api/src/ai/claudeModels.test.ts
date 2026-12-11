import { beforeEach, describe, expect, it, vi } from "vitest";

const mockList = vi.fn();
const mockRetrieve = vi.fn();
const mockGetDecryptedConfigValue = vi.fn();

vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  const RealAnthropic = actual.default;
  // A regular function so `new Anthropic()` works under vitest 4; the real
  // error classes are copied on so `instanceof Anthropic.NotFoundError` holds.
  const MockAnthropic = vi.fn(function () {
    return { models: { list: mockList, retrieve: mockRetrieve } };
  });
  Object.assign(MockAnthropic, {
    APIError: RealAnthropic.APIError,
    AuthenticationError: RealAnthropic.AuthenticationError,
    PermissionDeniedError: RealAnthropic.PermissionDeniedError,
    NotFoundError: RealAnthropic.NotFoundError,
    RateLimitError: RealAnthropic.RateLimitError,
    APIConnectionError: RealAnthropic.APIConnectionError,
    APIConnectionTimeoutError: RealAnthropic.APIConnectionTimeoutError,
  });
  return { ...actual, default: MockAnthropic };
});

vi.mock("../config/read", () => ({
  getDecryptedConfigValue: (...args: unknown[]) => mockGetDecryptedConfigValue(...args),
}));

const Anthropic = (await import("@anthropic-ai/sdk")).default;
const { listClaudeModels, testClaudeConnection } = await import("./claudeModels");

/** An SDK error instance without going through its constructor signature. */
function sdkError<T extends object>(cls: { prototype: T }, status: number): T {
  return Object.assign(Object.create(cls.prototype) as T, { status, message: "x" });
}

/** Mimics the SDK's auto-paginating list: an async iterable of model objects. */
function pages(models: unknown[]) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const m of models) yield m;
    },
  };
}

function config(values: Record<string, string | null>) {
  mockGetDecryptedConfigValue.mockImplementation((key: string) =>
    Promise.resolve(values[key] ?? null)
  );
}

beforeEach(() => {
  mockList.mockReset();
  mockRetrieve.mockReset();
});

describe("listClaudeModels", () => {
  it("returns not_configured without an API key", async () => {
    config({});
    expect(await listClaudeModels({} as never)).toEqual({ status: "not_configured" });
    expect(mockList).not.toHaveBeenCalled();
  });

  it("returns models newest first and skips malformed entries", async () => {
    config({ "ai.claude.api_key": "sk-test" });
    mockList.mockReturnValueOnce(
      pages([
        {
          id: "claude-haiku-4-5",
          display_name: "Claude Haiku 4.5",
          created_at: "2025-10-01T00:00:00Z",
        },
        {
          id: "claude-opus-5-5",
          display_name: "Claude Opus 5.5",
          created_at: "2026-11-01T00:00:00Z",
        },
        { nope: true },
        { id: "claude-sonnet-5-5", display_name: null, created_at: "2026-10-01T00:00:00Z" },
      ])
    );
    const r = await listClaudeModels({} as never);
    expect(r).toEqual({
      status: "ok",
      models: [
        {
          id: "claude-opus-5-5",
          displayName: "Claude Opus 5.5",
          createdAt: "2026-11-01T00:00:00Z",
        },
        {
          id: "claude-sonnet-5-5",
          displayName: "claude-sonnet-5-5",
          createdAt: "2026-10-01T00:00:00Z",
        },
        {
          id: "claude-haiku-4-5",
          displayName: "Claude Haiku 4.5",
          createdAt: "2025-10-01T00:00:00Z",
        },
      ],
    });
  });

  it("maps an auth failure to a friendly error", async () => {
    config({ "ai.claude.api_key": "sk-bad" });
    mockList.mockImplementationOnce(() => {
      throw sdkError(Anthropic.AuthenticationError, 401);
    });
    expect(await listClaudeModels({} as never)).toEqual({
      status: "error",
      error: "Invalid API key",
    });
  });
});

describe("testClaudeConnection", () => {
  it("fails without an API key", async () => {
    config({});
    expect(await testClaudeConnection({} as never)).toEqual({
      ok: false,
      error: "API key not configured",
    });
  });

  it("checks the saved model, falling back to the default", async () => {
    config({ "ai.claude.api_key": "sk-test" });
    mockRetrieve.mockResolvedValueOnce({ id: "claude-opus-5-5" });
    expect(await testClaudeConnection({} as never)).toEqual({ ok: true });
    expect(mockRetrieve).toHaveBeenCalledWith("claude-opus-5-5");
  });

  it("explains when the saved model is unavailable", async () => {
    config({ "ai.claude.api_key": "sk-test", "ai.claude.model": "claude-gone-1" });
    mockRetrieve.mockRejectedValueOnce(sdkError(Anthropic.NotFoundError, 404));
    expect(await testClaudeConnection({} as never)).toEqual({
      ok: false,
      error: 'Model "claude-gone-1" isn\'t available to this API key',
    });
  });
});
