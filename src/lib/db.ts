import postgres from "postgres";
import { databaseEnvironment } from "./database-env";

const { schema: SCHEMA, url: databaseUrl, previewBlocked } = databaseEnvironment(process.env);
if (!/^[a-z][a-z0-9_]{0,62}$/.test(SCHEMA)) throw new Error("Invalid database schema");
if (!databaseUrl && !previewBlocked) throw new Error("DATABASE_URL is required");
const g = globalThis as unknown as { __sql?: postgres.Sql };

export const sql: postgres.Sql =
  g.__sql ??
  // A blocked preview must still compile, and cannot open a production connection even if middleware is bypassed.
  (g.__sql = postgres(databaseUrl ?? "postgresql://127.0.0.1:1/company_records_preview_unconfigured", {
    prepare: false,
    max: 8, // more than 3 parallel queries were pipelined and could stall behind the Supabase pooler (6 Dec)
    idle_timeout: 20,
    connect_timeout: 15,
    // Always encrypt traffic to a remote database (the driver's default is plain text). Local test databases are exempt.
    ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(databaseUrl ?? "@127.0.0.1/") ? false : "require",
    connection: { search_path: `${SCHEMA},pg_catalog` },
    types: { bigint: postgres.BigInt },
  }));

export const schemaName = SCHEMA;
