import { getPublicPost } from "#lib/server/chiraura/repository.ts";
import { toPostView } from "#lib/server/chiraura/view.ts";
import { getDb } from "#lib/server/db/index.ts";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params }) => {
  const post = await getPublicPost(getDb(), params.publicId);
  if (!post) error(404, "見つかりません");
  return {
    post: toPostView(post, (publicId) => `/chiraura/images/${publicId}`),
  };
};
