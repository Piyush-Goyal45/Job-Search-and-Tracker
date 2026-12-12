import { expect, test } from "@playwright/test";
import { databaseEnvironment } from "../src/lib/database-env";

test("preview refuses a missing, shared or public-schema database", () => {
  const env = { VERCEL_ENV: "preview", DATABASE_URL: "production-uri" };
  for (const candidate of [
    env,
    { ...env, PREVIEW_DATABASE_URL: "production-uri", DB_SCHEMA: "test_preview" },
    { ...env, PREVIEW_DATABASE_URL: "test-uri", DB_SCHEMA: "public" },
  ]) {
    expect(databaseEnvironment(candidate)).toMatchObject({ previewBlocked: true, url: undefined });
  }
  expect(databaseEnvironment({ ...env, PREVIEW_DATABASE_URL: "test-uri", DB_SCHEMA: "test_preview" }))
    .toEqual({ previewBlocked: false, schema: "test_preview", url: "test-uri" });
  expect(databaseEnvironment({ VERCEL_ENV: "production", DATABASE_URL: "production-uri" }))
    .toEqual({ previewBlocked: false, schema: "public", url: "production-uri" });
});
