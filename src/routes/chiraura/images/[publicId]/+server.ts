import { getPublicImage } from "#lib/server/chiraura/repository.ts";
import { getDb } from "#lib/server/db/index.ts";
import { env } from "cloudflare:workers";
import type { RequestHandler } from "./$types";

/**
 * Public image delivery. Visibility is re-checked on every request, including
 * conditional requests, so a post that becomes private or deleted returns 404
 * even when the client still has a cached copy. Responses are `no-cache` so
 * browsers revalidate (ETag -> 304) instead of serving stale copies blindly.
 *
 * Workers Caching / Cache Rules must stay disabled for this route: a cache hit
 * would bypass the Worker and skip the visibility check.
 */
export const GET: RequestHandler = async ({ params, request }) => {
  const image = await getPublicImage(getDb(), params.publicId);
  if (!image) return new Response("Not Found", { status: 404 });

  const etag = `"${image.publicId}"`;
  const cacheControl = "public, no-cache";
  const ifNoneMatch = request.headers.get("if-none-match");
  if (
    ifNoneMatch &&
    ifNoneMatch.split(",").some((tag) => {
      const trimmed = tag.trim();
      return trimmed === "*" || trimmed === etag || trimmed === `W/${etag}`;
    })
  ) {
    return new Response(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": cacheControl },
    });
  }

  const object = await env.MEDIA.get(image.r2Key);
  if (!object) return new Response("Not Found", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Content-Type", "image/webp");
  headers.set("Content-Length", String(object.size));
  headers.set("ETag", etag);
  headers.set("Cache-Control", cacheControl);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(object.body, { headers });
};
