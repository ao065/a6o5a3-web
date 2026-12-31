import { getAdminImage } from "#lib/server/chiraura/repository.ts";
import { getDb } from "#lib/server/db/index.ts";
import { env } from "cloudflare:workers";
import type { RequestHandler } from "./$types";

/**
 * Image delivery for the admin area (public and private images alike).
 * /admin is protected by hooks (Access JWT in production, dev bypass in dev).
 * Never cached by shared caches.
 */
export const GET: RequestHandler = async ({ params }) => {
  const image = await getAdminImage(getDb(), params.publicId);
  if (!image) return new Response("Not Found", { status: 404 });

  const object = await env.MEDIA.get(image.r2Key);
  if (!object) return new Response("Not Found", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Content-Type", "image/webp");
  headers.set("Content-Length", String(object.size));
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(object.body, { headers });
};
