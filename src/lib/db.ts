import postgres from "postgres";

const SCHEMA = process.env.DB_SCHEMA || "public";
if (!/^[a-z][a-z0-9_]{0,62}$/.test(SCHEMA)) throw new Error("Invalid database schema");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const g = globalThis as unknown as { __sql?: postgres.Sql };

export const sql: postgres.Sql =
  g.__sql ??
  (g.__sql = postgres(databaseUrl, {
    prepare: false,
    max: 8, // more than 3 parallel queries were pipelined and could stall behind the Supabase pooler (6 Dec)
    idle_timeout: 20,
    connect_timeout: 15,
    connection: { search_path: `${SCHEMA},pg_catalog` },
    types: { bigint: postgres.BigInt },
  }));

export const schemaName = SCHEMA;
