import type { PostView } from "#lib/chiraura/types.ts";
import { formatDateTime, formatIso } from "../time";
import type { PostWithImages } from "./repository";

export function toPostView(post: PostWithImages, imageUrl: (publicId: string) => string): PostView {
  return {
    publicId: post.publicId,
    body: post.body,
    visibility: post.visibility,
    createdAt: formatDateTime(post.createdAt),
    createdAtIso: formatIso(post.createdAt),
    deletedAt: post.deletedAt === null ? null : formatDateTime(post.deletedAt),
    images: post.images.map((image) => ({
      publicId: image.publicId,
      url: imageUrl(image.publicId),
      width: image.width,
      height: image.height,
      alt: image.alt,
    })),
  };
}
