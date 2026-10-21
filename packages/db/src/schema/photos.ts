import { integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { restaurants } from "./restaurants";

export const photoSourceEnum = pgEnum("photo_source", ["user", "google_places"]);

export const restaurantPhotos = pgTable("restaurant_photos", {
  id: uuid("id").primaryKey().defaultRandom(),
  restaurantId: uuid("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  uploadedByUserId: text("uploaded_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
  filePath: text("file_path").notNull(),
  thumbPath: text("thumb_path").notNull(),
  width: integer("width"),
  height: integer("height"),
  byteSize: integer("byte_size").notNull(),
  source: photoSourceEnum("source").notNull().default("user"),
  // Set when the photo has been re-encoded at the current optimization standard.
  // Null = not yet optimized (targeted by the bulk "optimize existing" job).
  optimizedAt: timestamp("optimized_at"),
  // Full-size byte size before optimization (for savings reporting / revert).
  originalByteSize: integer("original_byte_size"),
  // Google Places photos: a stable fingerprint of the source photo (see
  // googlePhotoRef in @forkd/api) so a metadata refresh can top up to the default
  // photo count without re-downloading ones already stored. Null for user uploads
  // and for Google photos stored before this column existed.
  sourceRef: text("source_ref"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
