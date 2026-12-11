# @forkd/shared

Cross-cutting utilities shared across all Forkd workspaces. No side effects, no imports from other `@forkd/*` packages — this is the bottom of the dependency graph.

## Logger

`src/logger.ts` exports a Pino logger instance configured for structured JSON output.

**Redacted fields** (replaced with `[REDACTED]` in all log output):
`password`, `token`, `apiKey`, `api_key`, `secret`, `authorization`, `cookie`

In development (`NODE_ENV !== "production"`), logs are pretty-printed via `pino-pretty` with color. In production, output is newline-delimited JSON suitable for log aggregators.

**Usage:**

```ts
import { logger } from "@forkd/shared";
logger.info({ userId, action: "bootstrap" }, "Owner account created");
logger.error({ err }, "Something went wrong");
```

Never use `console.log` in production code — use the logger so structured fields are captured and secrets are redacted automatically.

**`LOG_LEVEL` env var** controls the minimum level (default: `info`). Valid values: `trace`, `debug`, `info`, `warn`, `error`, `fatal`.

## Safe external links (`url.ts`)

`z.string().url()` accepts any scheme, including `javascript:`, so a stored URL must never go
straight into an `href`. Schemas for user-supplied links use `z.httpUrl()`, and every external
link rendered from stored data goes through `safeExternalUrl()` (returns `null` for anything that
isn't http/https). `socialPlatformLabel()` names the button that links back to an imported post.

## Claude helpers (`aiModels.ts`)

`DEFAULT_CLAUDE_MODEL` is the single fallback model used when none is saved in Admin → AI.
`extractClaudeText()` reads the answer from a Claude response. Current models put a `thinking`
block first, so code must never assume `content[0]` is text. It also reports `refusal` stop
reasons so callers can show a clear error.
