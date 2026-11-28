// End-to-end tests (#14). Run with `npm run e2e` after `npx supabase start`.
// See tests/e2e/README.md.
import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The app under test and the helpers read the same local Supabase values.
// In CI the workflow writes .env.local from `supabase status`.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  // One flow, in order: later steps use what earlier steps created.
  fullyParallel: false,
  workers: 1,
  // A flaky step must show up, not be retried away.
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }]]
    : [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    // An entry-level phone: 390 px wide, touch.
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [{ name: "chromium-390", use: { browserName: "chromium" } }],
  webServer: {
    // Production build, with the /dev/ui gallery turned on like the demo.
    command: `npm run build && npx next start -p ${PORT}`,
    url: `${BASE_URL}/entrar`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      NEXT_PUBLIC_SHOW_DEV_UI: "1",
      NEXT_PUBLIC_SITE_URL: BASE_URL,
    },
  },
});
