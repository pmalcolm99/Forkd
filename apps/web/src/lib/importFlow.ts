import type { CreateRestaurantInput, ImportDraft } from "@forkd/shared";

/**
 * Where to send the user once a social-media import job finishes, or null to stay put.
 *
 * - completed with a draft → the regular "Add restaurant" page, prefilled.
 * - completed with a restaurant (jobs from before drafts existed) → that restaurant's edit page.
 * - duplicate → the existing restaurant's edit page with the "already in your list" banner.
 */
export function importRedirect(
  jobId: string | null,
  status: string | undefined,
  restaurantId: string | null | undefined,
  hasDraft: boolean
): string | null {
  if (!jobId) return null;
  if (status === "completed" && hasDraft) {
    return `/restaurants/new?importJob=${encodeURIComponent(jobId)}`;
  }
  if (status === "completed" && restaurantId) return `/restaurants/${restaurantId}/edit`;
  if (status === "duplicate_found" && restaurantId) {
    return `/restaurants/${restaurantId}/edit?duplicate=1`;
  }
  return null;
}

/** Map an import draft onto the Add form's fields. Cuisine is matched by name, case-insensitively. */
export function importDraftToPrefill(
  draft: ImportDraft,
  cuisines: { id: string; name: string }[]
): Partial<CreateRestaurantInput> {
  const cuisine = draft.cuisine?.trim().toLowerCase();
  const match = cuisine ? cuisines.find((c) => c.name.toLowerCase() === cuisine) : undefined;
  return {
    name: draft.name,
    address: draft.address,
    country: draft.country,
    state: draft.state ?? undefined,
    description: draft.description ?? undefined,
    cuisineTypeId: match?.id,
    website: draft.website ?? undefined,
    socialUrl: draft.socialUrl,
    googlePlaceId: draft.googlePlaceId ?? undefined,
    googleRating: draft.googleRating ?? undefined,
    latitude: draft.latitude ?? undefined,
    longitude: draft.longitude ?? undefined,
  };
}
