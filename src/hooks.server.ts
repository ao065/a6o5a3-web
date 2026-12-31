import { dev } from "$app/env";
import { verifyAccessJwt } from "#lib/server/auth/access.ts";
import type { Handle } from "@sveltejs/kit/hooks";
import { env } from "cloudflare:workers";

const DEV_USER = { email: "dev@example.com" };

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * `vite preview` runs the production build locally without Cloudflare Access
 * in front of it, so treat loopback requests like dev. Deployed Workers are
 * never served on these hostnames, so production stays fail-closed.
 */
function isLocalPreview(url: URL): boolean {
  return LOCAL_HOSTNAMES.has(url.hostname);
}

/**
 * Authentication is centralized here:
 * - `dev` builds and local preview bypass Access so /admin is usable locally.
 * - everything under /admin requires a valid Cloudflare Access JWT in production.
 * Public routes never require authentication. Per-post visibility is decided
 * in the repository layer, not here.
 */
export const handle: Handle = async ({ event, resolve }) => {
  event.locals.user = null;
  const { pathname } = event.url;
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");

  if (dev || isLocalPreview(event.url)) {
    event.locals.user = DEV_USER;
  } else if (isAdmin) {
    const token =
      event.request.headers.get("cf-access-jwt-assertion") ?? event.cookies.get("CF_Authorization");
    event.locals.user = token
      ? await verifyAccessJwt(token, {
          teamDomain: env.ACCESS_TEAM_DOMAIN,
          audience: env.ACCESS_AUD,
        })
      : null;
    if (!event.locals.user) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  }

  return resolve(event);
};
