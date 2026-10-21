import { z } from "zod";
import { countryCodeEnum } from "../countries";
import { usStateEnum } from "./restaurants";

// What a finished social-media import hands to the "Add restaurant" form.
// Written by the import worker to import_jobs.draft; validated again when read
// back through import.status before it reaches the browser.
export const importDraftSchema = z.object({
  name: z.string().min(1).max(200),
  address: z.string().max(500),
  country: countryCodeEnum,
  state: usStateEnum.nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  // Free-text cuisine from the AI extraction; the form maps it to a cuisine type.
  cuisine: z.string().max(100).nullable().optional(),
  website: z.string().url().nullable().optional(),
  googlePlaceId: z.string().nullable().optional(),
  googleRating: z.number().min(0).max(5).nullable().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  socialUrl: z.string().url().max(2000),
});
export type ImportDraft = z.infer<typeof importDraftSchema>;
