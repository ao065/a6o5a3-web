import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { nanoid } from "nanoid";
import { encodeCursor, type Cursor } from "#lib/chiraura/cursor.ts";
import type { Visibility } from "#lib/chiraura/validation.ts";
import type { Db } from "../db";
import { chirauraImages, chirauraPosts } from "../db/schema";
import { deleteImages } from "./storage";

export const FEED_PAGE_SIZE = 20;
const IMAGE_QUERY_CHUNK_SIZE = 100;
const MAX_ID_RETRIES = 3;

export type PostImage = {
  publicId: string;
  width: number;
  height: number;
  alt: string | null;
  position: number;
};

export type PostWithImages = {
  publicId: string;
  body: string;
  visibility: Visibility;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  images: PostImage[];
};

type PostRow = typeof chirauraPosts.$inferSelect;

function toPostImage(row: typeof chirauraImages.$inferSelect): PostImage {
  return {
    publicId: row.publicId,
    width: row.width,
    height: row.height,
    alt: row.alt,
    position: row.position,
  };
}

async function attachImages(db: Db, rows: PostRow[]): Promise<PostWithImages[]> {
  if (rows.length === 0) return [];
  const byPost = new Map<number, PostImage[]>();

  // D1 allows at most 100 bound parameters per query, so load images in chunks.
  for (let start = 0; start < rows.length; start += IMAGE_QUERY_CHUNK_SIZE) {
    const ids = rows.slice(start, start + IMAGE_QUERY_CHUNK_SIZE).map((row) => row.id);
    const imageRows = await db
      .select()
      .from(chirauraImages)
      .where(inArray(chirauraImages.postId, ids))
      .orderBy(chirauraImages.position, chirauraImages.id);

    for (const image of imageRows) {
      const list = byPost.get(image.postId) ?? [];
      list.push(toPostImage(image));
      byPost.set(image.postId, list);
    }
  }

  return rows.map((row) => ({
    publicId: row.publicId,
    body: row.body,
    visibility: row.visibility,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    images: byPost.get(row.id) ?? [],
  }));
}

/** Public feed: public and not deleted only. Ordered by (created_at, public_id) DESC. */
export async function listPublicPosts(
  db: Db,
  options: { cursor?: Cursor | null; limit?: number } = {},
): Promise<{ posts: PostWithImages[]; nextCursor: string | null }> {
  const limit = options.limit ?? FEED_PAGE_SIZE;
  const conditions = [eq(chirauraPosts.visibility, "public"), isNull(chirauraPosts.deletedAt)];
  if (options.cursor) {
    const { createdAt, publicId } = options.cursor;
    const cursorCondition = or(
      lt(chirauraPosts.createdAt, createdAt),
      and(eq(chirauraPosts.createdAt, createdAt), lt(chirauraPosts.publicId, publicId)),
    );
    if (cursorCondition) conditions.push(cursorCondition);
  }

  const rows = await db
    .select()
    .from(chirauraPosts)
    .where(and(...conditions))
    .orderBy(desc(chirauraPosts.createdAt), desc(chirauraPosts.publicId))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const posts = await attachImages(db, page);
  const last = page.at(-1);
  return {
    posts,
    nextCursor:
      hasMore && last ? encodeCursor({ createdAt: last.createdAt, publicId: last.publicId }) : null,
  };
}

/** Public permalink: returns null for private / deleted / unknown posts. */
export async function getPublicPost(db: Db, publicId: string): Promise<PostWithImages | null> {
  const rows = await db
    .select()
    .from(chirauraPosts)
    .where(
      and(
        eq(chirauraPosts.publicId, publicId),
        eq(chirauraPosts.visibility, "public"),
        isNull(chirauraPosts.deletedAt),
      ),
    )
    .limit(1);
  if (rows.length === 0) return null;
  const [post] = await attachImages(db, rows);
  return post ?? null;
}

/** Public image delivery: only images of public, non-deleted posts. */
export async function getPublicImage(
  db: Db,
  publicId: string,
): Promise<{ publicId: string; r2Key: string } | null> {
  const rows = await db
    .select({ publicId: chirauraImages.publicId, r2Key: chirauraImages.r2Key })
    .from(chirauraImages)
    .innerJoin(chirauraPosts, eq(chirauraImages.postId, chirauraPosts.id))
    .where(
      and(
        eq(chirauraImages.publicId, publicId),
        eq(chirauraPosts.visibility, "public"),
        isNull(chirauraPosts.deletedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** Admin image delivery: any image whose post has not been purged. */
export async function getAdminImage(db: Db, publicId: string): Promise<{ r2Key: string } | null> {
  const rows = await db
    .select({ r2Key: chirauraImages.r2Key })
    .from(chirauraImages)
    .innerJoin(chirauraPosts, eq(chirauraImages.postId, chirauraPosts.id))
    .where(eq(chirauraImages.publicId, publicId))
    .limit(1);
  return rows[0] ?? null;
}

/** Admin list: all posts that are not deleted. */
export async function listAdminPosts(db: Db): Promise<PostWithImages[]> {
  const rows = await db
    .select()
    .from(chirauraPosts)
    .where(isNull(chirauraPosts.deletedAt))
    .orderBy(desc(chirauraPosts.createdAt), desc(chirauraPosts.id));
  return attachImages(db, rows);
}

/** Admin trash: soft-deleted posts that can still be restored. */
export async function listTrashedPosts(db: Db): Promise<PostWithImages[]> {
  const rows = await db
    .select()
    .from(chirauraPosts)
    .where(isNotNull(chirauraPosts.deletedAt))
    .orderBy(desc(chirauraPosts.deletedAt), desc(chirauraPosts.id));
  return attachImages(db, rows);
}

export type NewImage = {
  publicId: string;
  r2Key: string;
  width: number;
  height: number;
  bytes: number;
  alt: string | null;
  position: number;
};

type CreatePostInput = {
  publicId: string;
  body: string;
  visibility: Visibility;
  createdAt: number;
  images: NewImage[];
};

async function insertPostBatch(db: Db, input: CreatePostInput): Promise<void> {
  const postInsert = db.insert(chirauraPosts).values({
    publicId: input.publicId,
    body: input.body,
    visibility: input.visibility,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
  });
  const imageInserts = input.images.map((image) =>
    db.insert(chirauraImages).values({
      publicId: image.publicId,
      postId: sql`(select id from chiraura_posts where public_id = ${input.publicId})`,
      r2Key: image.r2Key,
      width: image.width,
      height: image.height,
      bytes: image.bytes,
      alt: image.alt,
      position: image.position,
    }),
  );
  const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [postInsert, ...imageInserts];
  await db.batch(statements);
}

/**
 * Inserts the post and its images in one D1 batch (a single transaction).
 * Images reference the post via a subquery on public_id because the numeric
 * id is assigned inside the same batch. Public IDs are regenerated on a
 * unique-constraint collision.
 */
export async function createPost(db: Db, input: CreatePostInput): Promise<void> {
  let publicId = input.publicId;
  let images = input.images;

  for (let attempt = 0; ; attempt++) {
    try {
      await insertPostBatch(db, { ...input, publicId, images });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        attempt >= MAX_ID_RETRIES - 1 ||
        !/UNIQUE constraint failed: chiraura_(posts|images)\.public_id/.test(message)
      ) {
        throw error;
      }
      publicId = nanoid(21);
      images = images.map((image) => ({ ...image, publicId: nanoid(21) }));
    }
  }
}

export async function softDeletePost(db: Db, publicId: string, now: number): Promise<boolean> {
  const result = await db
    .update(chirauraPosts)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(chirauraPosts.publicId, publicId), isNull(chirauraPosts.deletedAt)));
  return (result.meta?.changes ?? 0) > 0;
}

export async function restorePost(
  db: Db,
  publicId: string,
  now: number,
  graceMs: number,
): Promise<boolean> {
  const result = await db
    .update(chirauraPosts)
    .set({ deletedAt: null, updatedAt: now })
    .where(
      and(
        eq(chirauraPosts.publicId, publicId),
        isNotNull(chirauraPosts.deletedAt),
        gte(chirauraPosts.deletedAt, now - graceMs),
      ),
    );
  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Hard-deletes posts whose deleted_at is older than the grace period.
 * R2 objects are removed first; DB rows are only removed when that succeeds,
 * so a failed R2 delete leaves the rows behind to be retried next time.
 */
export async function purgeTrashedPosts(
  db: Db,
  bucket: R2Bucket,
  options: { now: number; graceMs: number },
): Promise<{ purgedPosts: number; purgedImages: number }> {
  const cutoff = options.now - options.graceMs;
  const targets = await db
    .select()
    .from(chirauraPosts)
    .where(and(isNotNull(chirauraPosts.deletedAt), lte(chirauraPosts.deletedAt, cutoff)))
    .limit(50);

  let purgedPosts = 0;
  let purgedImages = 0;
  for (const post of targets) {
    const images = await db
      .select({ id: chirauraImages.id, r2Key: chirauraImages.r2Key })
      .from(chirauraImages)
      .where(eq(chirauraImages.postId, post.id));

    try {
      await deleteImages(
        bucket,
        images.map((image) => image.r2Key),
      );
    } catch {
      continue;
    }

    try {
      await db.batch([
        db.delete(chirauraImages).where(eq(chirauraImages.postId, post.id)),
        db.delete(chirauraPosts).where(eq(chirauraPosts.id, post.id)),
      ]);
    } catch (error) {
      console.error("chiraura purge db delete failed", error);
      continue;
    }
    purgedPosts++;
    purgedImages += images.length;
  }
  return { purgedPosts, purgedImages };
}
