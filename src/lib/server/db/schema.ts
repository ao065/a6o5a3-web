import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const chirauraPosts = sqliteTable(
  "chiraura_posts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    publicId: text("public_id").notNull().unique(),
    body: text("body").notNull(),
    visibility: text("visibility", { enum: ["public", "private"] })
      .notNull()
      .default("public"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (t) => [
    index("chiraura_posts_feed_idx").on(t.visibility, t.createdAt, t.publicId),
    index("chiraura_posts_created_idx").on(t.createdAt, t.id),
    index("chiraura_posts_deleted_idx").on(t.deletedAt),
  ],
);

export const chirauraImages = sqliteTable(
  "chiraura_images",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    publicId: text("public_id").notNull().unique(),
    postId: integer("post_id")
      .notNull()
      .references(() => chirauraPosts.id),
    r2Key: text("r2_key").notNull().unique(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    alt: text("alt"),
    position: integer("position").notNull(),
  },
  (t) => [index("chiraura_images_post_idx").on(t.postId)],
);
