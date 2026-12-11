# @forkd/api

tRPC routers and business logic for Forkd. All client-server contracts live here.

## Procedure tiers

Every procedure is wrapped in one of four levels enforced by middleware in `src/trpc.ts`:

| Export               | Who can call it                                  |
| -------------------- | ------------------------------------------------ |
| `publicProcedure`    | Anyone, no session required                      |
| `protectedProcedure` | Any authenticated user                           |
| `adminProcedure`     | Users where `isAdmin = true` or `isOwner = true` |
| `ownerProcedure`     | The single user where `isOwner = true`           |

RBAC is enforced here in the API layer. Hiding a button in the UI is not authorization.

## Router layout

One file per domain area under `src/routers/`:

- **`auth.ts`** — `me`, `updateProfile`, `completeBootstrap`

Additional routers will be added in later phases: `restaurants`, `reviews`, `photos`, `cuisines`, `import`, `users`, `config`, `backups`.

## Adding a new router

1. Create `src/routers/<domain>.ts`
2. Export a router built with `router({ ... })` from `../trpc`
3. Add it to `src/root.ts` under `appRouter`
4. The TypeScript types flow automatically to the client via `@forkd/trpc`

## Test fixtures

**`src/external/test-fixtures/silence.mp3`** — A 1-second silent MPEG1 Layer3 mono 32 kbps MP3.
Used by `config.testWhisper` to verify the OpenAI Whisper API key.

The file is committed as a binary blob. To regenerate it (requires ffmpeg):

```
ffmpeg -f lavfi -i anullsrc=r=44100:cl=mono -t 1 -q:a 9 -acodec libmp3lame \
  src/external/test-fixtures/silence.mp3
```

After regenerating, update the `SILENCE_MP3_BASE64` constant in `src/routers/config.ts`:

```
base64 -i src/external/test-fixtures/silence.mp3
```

## Google Places API key security

The Google Places API key is stored encrypted in the `app_config` table and set through the admin UI — it is never committed to source. However, because this repo is public, an accidentally committed key could be abused. To limit cost exposure:

1. **Restrict the key to the server's IP.** In the Google Cloud Console → Credentials → your API key → "Application restrictions" → "IP addresses". Add the server's public egress IP. This prevents the key from being used from any other origin even if leaked.
2. **Restrict the key to a single API.** Under "API restrictions" → "Restrict key" → select "Places API (New)" only.
3. **Enable a billing alert.** In Google Cloud Billing, set a budget alert at a low threshold (e.g., $10/month). Google's $200/month free credit covers family-scale usage, but an unrestricted key is a cost risk.
4. **Rotate the key** by re-entering it in the admin UI (no restart needed; the value is read at call time).

## Testing

```
pnpm test
```

Tests run with Vitest in Node environment. The `next/headers`, `@forkd/auth`, and `@forkd/shared` modules are mocked — no real DB or Next.js runtime required.

## Google Places photos

Restaurants linked to Google Places are topped up to `DEFAULT_PHOTO_TARGET` (5) photos by
`topUpGooglePhotos` in `routers/restaurants.ts` — on create, on "Refresh metadata", and during
the admin bulk refresh. User uploads count toward the target. Each stored Google photo keeps a
fingerprint in `restaurant_photos.source_ref` (`googlePhotoRef`: pixel size + contributor URI),
because Google's photo `name` token can change between requests. `selectGooglePhotosToFetch`
(`external/google-photo.ts`) skips candidates already stored and, for photos saved before
fingerprints existed, assumes they were the first ones in Google's order.

## Claude models (`ai/claudeModels.ts`)

`config.listClaudeModels` (admin-only) lists the models the saved API key can use, through the
Anthropic Models API (`GET /v1/models`), newest first. Admin → AI refetches it on every visit and
from its refresh button, so new Claude models appear without a Forkd release. `config.testClaude`
checks the key and the saved model with `models.retrieve()`. Neither call generates tokens.

Claude calls never send `temperature`/`top_p`/`top_k`: SDK 1.x uses API version `2026-10-21`,
which rejects them. They also don't send `thinking` or `effort`, so any model picked in the
dropdown (including older ones) works with its own defaults.
