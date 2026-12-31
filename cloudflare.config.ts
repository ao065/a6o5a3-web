import { bindings, defineConfig } from "cf/config";

// Keep local dev and preview on the same D1 state. In production, set
// CLOUDFLARE_DATABASE_ID to the real D1 database id (see .env.example).
const databaseId = process.env.CLOUDFLARE_DATABASE_ID || "DB";

export default defineConfig({
  worker: {
    name: "a6o5a3-web",
    compatibilityDate: "2026-12-27",
    observability: {
      enabled: true,
    },
    env: {
      DB: bindings.d1({ name: "a6o5a3-web-db", id: databaseId }),
      MEDIA: bindings.r2({ name: "a6o5a3-web-media" }),
      ACCESS_TEAM_DOMAIN: bindings.secret(),
      ACCESS_AUD: bindings.secret(),
    },
  },
});
