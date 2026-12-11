import { describe, expect, it } from "vitest";
import { importDraftSchema } from "./imports";
import { createRestaurantInput } from "./restaurants";

const draft = {
  name: "Casa Bonita",
  address: "6715 W Colfax Ave, Lakewood, CO",
  country: "US",
  state: "CO",
  socialUrl: "https://www.tiktok.com/@user/video/1",
};

describe("importDraftSchema", () => {
  it("accepts a minimal draft", () => {
    expect(importDraftSchema.safeParse(draft).success).toBe(true);
  });

  it("accepts nulls for optional Google fields", () => {
    const r = importDraftSchema.safeParse({
      ...draft,
      description: null,
      cuisine: null,
      website: null,
      googlePlaceId: null,
      googleRating: null,
      latitude: null,
      longitude: null,
    });
    expect(r.success).toBe(true);
  });

  it("requires the source post URL", () => {
    expect(importDraftSchema.safeParse({ ...draft, socialUrl: undefined }).success).toBe(false);
  });

  it("rejects an empty name and an invalid state", () => {
    expect(importDraftSchema.safeParse({ ...draft, name: "" }).success).toBe(false);
    expect(importDraftSchema.safeParse({ ...draft, state: "XX" }).success).toBe(false);
  });
});

describe("createRestaurantInput.socialUrl", () => {
  it("accepts the import's post URL", () => {
    const r = createRestaurantInput.safeParse(draft);
    expect(r.success && r.data.socialUrl).toBe(draft.socialUrl);
  });

  it("rejects a non-URL", () => {
    expect(createRestaurantInput.safeParse({ ...draft, socialUrl: "nope" }).success).toBe(false);
    expect(
      createRestaurantInput.safeParse({ ...draft, socialUrl: "javascript:alert(1)" }).success
    ).toBe(false);
    expect(
      createRestaurantInput.safeParse({ ...draft, website: "javascript:alert(1)" }).success
    ).toBe(false);
  });
});
