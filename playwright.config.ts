import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

if (!process.env.BASE_URL) {
  process.env.E2E_USER ||= "test-candidate";
  process.env.E2E_PASS ||= randomUUID();
  process.env.SESSION_SECRET ||= randomUUID();
  process.env.DOT_QUEUE_SECRET ||= "synthetic-queue-secret-test-database-only";
}

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 75_000,
  expect: { timeout: 25_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: process.env.BASE_URL || "http://localhost:3100", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] } }],
  webServer: process.env.BASE_URL ? undefined : {
    command: "npx next start -p 3100",
    url: "http://localhost:3100/login",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      APP_USERNAME: process.env.E2E_USER!,
      APP_PASSWORD: process.env.E2E_PASS!,
      DB_SCHEMA: process.env.E2E_DB_SCHEMA || "test",
      INSECURE_COOKIE: "1",
    },
  },
});
