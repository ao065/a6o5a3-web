import { dev } from "$app/env";
import { verifyAccessJwt } from "#lib/server/auth/access.ts";
import type { Handle } from "@sveltejs/kit/hooks";
import { env } from "cloudflare:workers";

const DEV_USER = { email: "dev@example.com" };

/**
 * Authentication is centralized here:
 * - `dev` builds bypass Access so local development and e2e tests can use /admin.
 * - everything under /admin requires a valid Cloudflare Access JWT in production.
 * Public routes never require authentication. Per-post visibility is decided
 * in the repository layer, not here.
 */
export const handle: Handle = async ({ event, resolve }) => {
  event.locals.user = null;
  const { pathname } = event.url;
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");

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
