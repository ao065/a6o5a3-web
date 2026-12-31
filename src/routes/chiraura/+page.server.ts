import { decodeCursor } from "#lib/chiraura/cursor.ts";
import { listPublicPosts } from "#lib/server/chiraura/repository.ts";
import { toPostView } from "#lib/server/chiraura/view.ts";
import { getDb } from "#lib/server/db/index.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url }) => {
  const cursor = decodeCursor(url.searchParams.get("before"));
  const { posts, nextCursor } = await listPublicPosts(getDb(), { cursor });
  return {
    posts: posts.map((post) => toPostView(post, (publicId) => `/chiraura/images/${publicId}`)),
    nextCursor,
  };
};
