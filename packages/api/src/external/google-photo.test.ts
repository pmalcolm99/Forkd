import { describe, expect, it } from "vitest";
import { selectGooglePhotosToFetch } from "./google-photo";
import { googlePhotoRef } from "./google-places";

const candidates = Array.from({ length: 10 }, (_, i) => ({
  name: `places/x/photos/${i}`,
  ref: `ref-${i}`,
}));
const names = (list: { name: string }[]) => list.map((c) => c.name.split("/").pop());

describe("selectGooglePhotosToFetch", () => {
  it("fetches 5 for a restaurant with no photos", () => {
    const r = selectGooglePhotosToFetch(candidates, {
      totalCount: 0,
      storedRefs: [],
      legacyGoogleCount: 0,
    });
    expect(names(r)).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("tops up an old import with 1 legacy Google photo, skipping the first candidate", () => {
    const r = selectGooglePhotosToFetch(candidates, {
      totalCount: 1,
      storedRefs: [],
      legacyGoogleCount: 1,
    });
    expect(names(r)).toEqual(["1", "2", "3", "4"]);
  });

  it("fetches nothing when the listing already has 5 photos of any source", () => {
    const r = selectGooglePhotosToFetch(candidates, {
      totalCount: 5,
      storedRefs: [],
      legacyGoogleCount: 0,
    });
    expect(r).toEqual([]);
  });

  it("counts user uploads toward the target", () => {
    const r = selectGooglePhotosToFetch(candidates, {
      totalCount: 3,
      storedRefs: [],
      legacyGoogleCount: 0,
    });
    expect(names(r)).toEqual(["0", "1"]);
  });

  it("skips Google photos already stored by ref, wherever they are", () => {
    const r = selectGooglePhotosToFetch(candidates, {
      totalCount: 2,
      storedRefs: ["ref-0", "ref-3"],
      legacyGoogleCount: 0,
    });
    expect(names(r)).toEqual(["1", "2", "4"]);
  });

  it("matches refs as a multiset so a shared fingerprint doesn't hide a distinct photo", () => {
    const dupes = [
      { name: "a", ref: "same" },
      { name: "b", ref: "same" },
      { name: "c", ref: "other" },
    ];
    const r = selectGooglePhotosToFetch(dupes, {
      totalCount: 1,
      storedRefs: ["same"],
      legacyGoogleCount: 0,
    });
    expect(r.map((c) => c.name)).toEqual(["b", "c"]);
  });

  it("combines legacy and ref'd photos", () => {
    // Legacy photo was candidate 0; a later top-up stored 1 and 2 with refs.
    const r = selectGooglePhotosToFetch(candidates, {
      totalCount: 3,
      storedRefs: ["ref-1", "ref-2"],
      legacyGoogleCount: 1,
    });
    expect(names(r)).toEqual(["3", "4"]);
  });

  it("returns what's available when Google has fewer photos than needed", () => {
    const r = selectGooglePhotosToFetch(candidates.slice(0, 2), {
      totalCount: 0,
      storedRefs: [],
      legacyGoogleCount: 0,
    });
    expect(names(r)).toEqual(["0", "1"]);
  });
});

describe("googlePhotoRef", () => {
  it("fingerprints by size and first author, not by the rotating name", () => {
    const a = googlePhotoRef({
      name: "places/x/photos/AAA",
      widthPx: 4032,
      heightPx: 3024,
      authorAttributions: [{ uri: "https://maps.google.com/maps/contrib/123" }],
    });
    const b = googlePhotoRef({
      name: "places/x/photos/BBB",
      widthPx: 4032,
      heightPx: 3024,
      authorAttributions: [{ uri: "https://maps.google.com/maps/contrib/123" }],
    });
    expect(a).toBe(b);
    expect(a).toBe("4032x3024:https://maps.google.com/maps/contrib/123");
  });

  it("tolerates missing fields", () => {
    expect(googlePhotoRef({ name: "n" })).toBe("0x0:");
  });
});
