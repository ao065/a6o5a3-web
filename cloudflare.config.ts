import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "a6o5a3-web",
    compatibilityDate: "2026-12-27",
    observability: {
      enabled: true,
    },
    env: {
      DB: bindings.d1({ name: "a6o5a3-web-db" }),
      MEDIA: bindings.r2({ name: "a6o5a3-web-media" }),
      ACCESS_TEAM_DOMAIN: bindings.secret(),
      ACCESS_AUD: bindings.secret(),
    },
  },
});
