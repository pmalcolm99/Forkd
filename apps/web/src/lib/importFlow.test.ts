import { describe, expect, it } from "vitest";
import type { ImportDraft } from "@forkd/shared";
import { importDraftToPrefill, importRedirect } from "./importFlow";

const JOB = "00000000-0000-0000-0000-000000000001";
const RID = "00000000-0000-0000-0000-000000000002";

describe("importRedirect", () => {
  it("sends a completed draft to the Add page", () => {
    expect(importRedirect(JOB, "completed", null, true)).toBe(`/restaurants/new?importJob=${JOB}`);
  });

  it("sends a legacy completed job (restaurant already created) to edit", () => {
    expect(importRedirect(JOB, "completed", RID, false)).toBe(`/restaurants/${RID}/edit`);
  });

  it("sends a duplicate to the existing restaurant's edit page", () => {
    expect(importRedirect(JOB, "duplicate_found", RID, false)).toBe(
      `/restaurants/${RID}/edit?duplicate=1`
    );
  });

  it("stays put while running, on failure, or without a job", () => {
    expect(importRedirect(JOB, "extracting", null, false)).toBeNull();
    expect(importRedirect(JOB, "failed", null, false)).toBeNull();
    expect(importRedirect(null, "completed", RID, true)).toBeNull();
  });
});

describe("importDraftToPrefill", () => {
  const draft: ImportDraft = {
    name: "Casa Bonita",
    address: "6715 W Colfax Ave, Lakewood, CO",
    country: "US",
    state: "CO",
    description: "Cliff divers.",
    cuisine: " mexican ",
    website: null,
    googlePlaceId: "ChIJtest",
    googleRating: 4.1,
    latitude: 39.74,
    longitude: -105.07,
    socialUrl: "https://www.tiktok.com/@user/video/1",
  };

  it("maps fields and matches cuisine by name", () => {
    const p = importDraftToPrefill(draft, [
      { id: "c1", name: "Italian" },
      { id: "c2", name: "Mexican" },
    ]);
    expect(p).toMatchObject({
      name: "Casa Bonita",
      state: "CO",
      description: "Cliff divers.",
      cuisineTypeId: "c2",
      website: undefined,
      socialUrl: "https://www.tiktok.com/@user/video/1",
      googlePlaceId: "ChIJtest",
      googleRating: 4.1,
    });
  });

  it("leaves cuisine unset when there's no match", () => {
    expect(importDraftToPrefill(draft, []).cuisineTypeId).toBeUndefined();
  });
});
