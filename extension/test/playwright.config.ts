import { defineConfig, devices } from "@playwright/test";
// Extension tests: no dashboard server or database involved (the service worker is stubbed in-page).
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: true,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 1600 }, bypassCSP: true },   // real content scripts are exempt from page CSP; injected test scripts are not
});
