import postgres from "postgres";

const SCHEMA = (process.env.DB_SCHEMA || "public").replace(/[^a-z_]/g, "");
const g = globalThis as unknown as { __sql?: postgres.Sql };

export const sql: postgres.Sql =
  g.__sql ??
  (g.__sql = postgres(process.env.DATABASE_URL as string, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 15,
    connection: { search_path: `${SCHEMA},public` },
    types: { bigint: postgres.BigInt },
  }));

export const schemaName = SCHEMA;
