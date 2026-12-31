import { defineConfig } from "@playwright/test";

// The admin area relies on the dev-only Access bypass, so e2e runs against
// the dev server (not a production build).
export default defineConfig({
  webServer: {
    command: "vp dev --port 4173 --bypass-lock",
    port: 4173,
    reuseExistingServer: !process.env.CI,
  },
  testMatch: "**/*.e2e.{ts,js}",
  fullyParallel: false,
  workers: 1,
});
