import { z } from "zod";
import type { db as dbType } from "@forkd/db";
import { recordApiUsage } from "@forkd/db";
import { logger, parseGooglePriceLevel, type OpeningHours } from "@forkd/shared";
import { getDecryptedConfigValue } from "../config/read";

/** A Google Places photo we could download: its API resource name plus a stable fingerprint. */
export type GooglePhotoCandidate = {
  // Resource name used to fetch the media ("places/…/photos/…"). Google may rotate it.
  name: string;
  // Stable identity for de-duplication — see googlePhotoRef.
  ref: string;
};

// Google returns at most 10 photos per place; keep them all so a top-up has spares
// beyond the ones already stored.
const MAX_PHOTO_CANDIDATES = 10;

export type SearchResult = {
  placeId: string;
  name: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  rating: number | null;
  ratingsTotal: number | null;
  website: string | null;
  photos: GooglePhotoCandidate[];
  // ISO 3166-1 alpha-2 country code (e.g. "US", "JP") parsed from address components.
  countryCode: string | null;
  // 2-letter US state code parsed from administrative_area_level_1 (US only).
  stateCode: string | null;
  priceLevel: number | null;
  openingHours: OpeningHours | null;
};

export type SearchPlacesResult =
  | { status: "success"; results: SearchResult[] }
  | { status: "not_configured" }
  | { status: "failed"; error: string };

export type GetPlaceRatingResult =
  | {
      status: "success";
      rating: number | null;
      ratingsTotal: number | null;
      latitude: number | null;
      longitude: number | null;
      photos: GooglePhotoCandidate[];
      priceLevel: number | null;
      openingHours: OpeningHours | null;
    }
  | { status: "not_configured" }
  | { status: "failed"; error: string };

const addressComponentSchema = z.object({
  longText: z.string(),
  shortText: z.string(),
  types: z.array(z.string()),
});

const openingHoursPointSchema = z.object({
  day: z.number().int(),
  hour: z.number().int(),
  minute: z.number().int(),
});
const regularOpeningHoursSchema = z.object({
  periods: z
    .array(z.object({ open: openingHoursPointSchema, close: openingHoursPointSchema.optional() }))
    .optional(),
  weekdayDescriptions: z.array(z.string()).optional(),
});

/** Merge Google's regularOpeningHours + utcOffsetMinutes into our stored shape. */
function buildOpeningHours(
  reg: z.infer<typeof regularOpeningHoursSchema> | undefined,
  utcOffsetMinutes: number | undefined
): OpeningHours | null {
  const oh: OpeningHours = {};
  if (reg?.weekdayDescriptions) oh.weekdayDescriptions = reg.weekdayDescriptions;
  if (reg?.periods) oh.periods = reg.periods;
  if (typeof utcOffsetMinutes === "number") oh.utcOffsetMinutes = utcOffsetMinutes;
  return Object.keys(oh).length > 0 ? oh : null;
}

const photoSchema = z.object({
  name: z.string(),
  widthPx: z.number().int().optional(),
  heightPx: z.number().int().optional(),
  authorAttributions: z.array(z.object({ uri: z.string().optional() })).optional(),
});

/**
 * Fingerprint a Google photo by its pixel size and contributor. Google's photo
 * `name` token can change between requests for the same photo; these fields
 * don't, so this is what we store (restaurant_photos.source_ref) to recognise
 * photos we already have.
 */
export function googlePhotoRef(photo: z.infer<typeof photoSchema>): string {
  const author = photo.authorAttributions?.[0]?.uri ?? "";
  return `${photo.widthPx ?? 0}x${photo.heightPx ?? 0}:${author}`;
}

function toCandidates(photos: z.infer<typeof photoSchema>[] | undefined): GooglePhotoCandidate[] {
  return (photos ?? [])
    .slice(0, MAX_PHOTO_CANDIDATES)
    .map((ph) => ({ name: ph.name, ref: googlePhotoRef(ph) }));
}

const placeSchema = z.object({
  id: z.string(),
  displayName: z.object({ text: z.string() }),
  formattedAddress: z.string(),
  location: z.object({ latitude: z.number(), longitude: z.number() }),
  rating: z.number().optional(),
  userRatingCount: z.number().int().optional(),
  websiteUri: z.string().optional(),
  photos: z.array(photoSchema).optional(),
  addressComponents: z.array(addressComponentSchema).optional(),
  priceLevel: z.string().optional(),
  regularOpeningHours: regularOpeningHoursSchema.optional(),
  utcOffsetMinutes: z.number().int().optional(),
});

/** Pull the ISO country code and (US) state code out of Google address components. */
function parseRegion(components: z.infer<typeof addressComponentSchema>[] | undefined): {
  countryCode: string | null;
  stateCode: string | null;
} {
  if (!components) return { countryCode: null, stateCode: null };
  const country = components.find((c) => c.types.includes("country"));
  const admin1 = components.find((c) => c.types.includes("administrative_area_level_1"));
  const countryCode = country?.shortText ?? null;
  // administrative_area_level_1 shortText is the 2-letter state code for the US.
  const stateCode = countryCode === "US" ? (admin1?.shortText ?? null) : null;
  return { countryCode, stateCode };
}

const searchResponseSchema = z.object({
  places: z.array(placeSchema).optional().default([]),
});

const ratingResponseSchema = z.object({
  id: z.string(),
  rating: z.number().optional(),
  userRatingCount: z.number().int().optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  photos: z.array(photoSchema).optional(),
  priceLevel: z.string().optional(),
  regularOpeningHours: regularOpeningHoursSchema.optional(),
  utcOffsetMinutes: z.number().int().optional(),
});

const TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const PLACE_DETAILS_BASE = "https://places.googleapis.com/v1/places";
const TIMEOUT_MS = 10_000;

type LocationBias = {
  low: { latitude: number; longitude: number };
  high: { latitude: number; longitude: number };
};

export async function searchPlaces(
  query: string,
  db: typeof dbType,
  locationBias?: LocationBias
): Promise<SearchPlacesResult> {
  const apiKey = await getDecryptedConfigValue("google_places.api_key", db);
  if (!apiKey) return { status: "not_configured" };

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);

  try {
    const resp = await fetch(TEXT_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.websiteUri,places.photos,places.addressComponents,places.priceLevel,places.regularOpeningHours,places.utcOffsetMinutes",
      },
      body: JSON.stringify({
        textQuery: query,
        maxResultCount: 5,
        ...(locationBias && {
          locationBias: { rectangle: { low: locationBias.low, high: locationBias.high } },
        }),
      }),
      signal: ac.signal,
    });
    clearTimeout(timer);
    void recordApiUsage(db, "search").catch(() => {});

    if (!resp.ok) {
      logger.warn(
        { event: "google_places_search_error", status: resp.status },
        "Google Places text search returned non-200"
      );
      return { status: "failed", error: `API returned ${resp.status}` };
    }

    const raw = await resp.json();
    const parsed = searchResponseSchema.safeParse(raw);
    if (!parsed.success) {
      logger.warn(
        { event: "google_places_search_parse_error", issues: parsed.error.issues },
        "Google Places search response failed schema validation"
      );
      return { status: "failed", error: "Could not parse response" };
    }

    const results: SearchResult[] = parsed.data.places.map((p) => {
      const { countryCode, stateCode } = parseRegion(p.addressComponents);
      return {
        placeId: p.id,
        name: p.displayName.text,
        formattedAddress: p.formattedAddress,
        latitude: p.location.latitude,
        longitude: p.location.longitude,
        rating: p.rating ?? null,
        ratingsTotal: p.userRatingCount ?? null,
        website: p.websiteUri ?? null,
        photos: toCandidates(p.photos),
        countryCode,
        stateCode,
        priceLevel: parseGooglePriceLevel(p.priceLevel),
        openingHours: buildOpeningHours(p.regularOpeningHours, p.utcOffsetMinutes),
      };
    });

    return { status: "success", results };
  } catch (err) {
    clearTimeout(timer);
    logger.error(
      { event: "google_places_search_failed", err },
      "Google Places search request failed"
    );
    return { status: "failed", error: err instanceof Error ? err.message : "Unknown error" };
  }
}

export async function getPlaceRating(
  placeId: string,
  db: typeof dbType
): Promise<GetPlaceRatingResult> {
  const apiKey = await getDecryptedConfigValue("google_places.api_key", db);
  if (!apiKey) return { status: "not_configured" };

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);

  try {
    const resp = await fetch(`${PLACE_DETAILS_BASE}/${placeId}`, {
      method: "GET",
      headers: {
        "X-Goog-Api-Key": apiKey,
        // Place Details field mask has NO "places." prefix (unlike text search)
        "X-Goog-FieldMask":
          "id,rating,userRatingCount,location,photos,priceLevel,regularOpeningHours,utcOffsetMinutes",
      },
      signal: ac.signal,
    });
    clearTimeout(timer);
    void recordApiUsage(db, "details").catch(() => {});

    if (!resp.ok) {
      logger.warn(
        { event: "google_places_rating_error", status: resp.status, placeId },
        "Google Places details returned non-200"
      );
      return { status: "failed", error: `API returned ${resp.status}` };
    }

    const raw = await resp.json();
    const parsed = ratingResponseSchema.safeParse(raw);
    if (!parsed.success) {
      logger.warn(
        { event: "google_places_rating_parse_error", issues: parsed.error.issues },
        "Google Places details response failed schema validation"
      );
      return { status: "failed", error: "Could not parse response" };
    }

    return {
      status: "success",
      rating: parsed.data.rating ?? null,
      ratingsTotal: parsed.data.userRatingCount ?? null,
      latitude: parsed.data.location?.latitude ?? null,
      longitude: parsed.data.location?.longitude ?? null,
      photos: toCandidates(parsed.data.photos),
      priceLevel: parseGooglePriceLevel(parsed.data.priceLevel),
      openingHours: buildOpeningHours(
        parsed.data.regularOpeningHours,
        parsed.data.utcOffsetMinutes
      ),
    };
  } catch (err) {
    clearTimeout(timer);
    logger.error(
      { event: "google_places_rating_failed", err },
      "Google Places details request failed"
    );
    return { status: "failed", error: err instanceof Error ? err.message : "Unknown error" };
  }
}
