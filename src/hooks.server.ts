import { dev } from "$app/env";
import { verifyAccessJwt } from "#lib/server/auth/access.ts";
import type { Handle } from "@sveltejs/kit/hooks";
import { env } from "cloudflare:workers";

const DEV_USER = { email: "dev@example.com" };

function isAdminPath(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURI(pathname);
  } catch {
    return pathname === "/admin" || pathname.startsWith("/admin/");
  }
  return decoded === "/admin" || decoded.startsWith("/admin/");
}

/**
 * Authentication is centralized here:
 * - `dev` builds bypass Access so /admin is usable locally.
 * - everything under /admin requires a valid Cloudflare Access JWT in production.
 * Public routes never require authentication. Per-post visibility is decided
 * in the repository layer, not here.
 */
export const handle: Handle = async ({ event, resolve }) => {
  event.locals.user = null;
  const routeId: string | null = event.route.id;
  const isAdmin =
    routeId === "/admin" || !!routeId?.startsWith("/admin/") || isAdminPath(event.url.pathname);

  if (dev) {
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
