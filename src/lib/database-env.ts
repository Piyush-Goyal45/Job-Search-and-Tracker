type DatabaseEnvironment = Record<string, string | undefined>;

export function databaseEnvironment(env: DatabaseEnvironment) {
  const preview = env.VERCEL_ENV === "preview";
  const schema = env.DB_SCHEMA || "public";
  const url = preview ? env.PREVIEW_DATABASE_URL : env.DATABASE_URL;
  const previewBlocked = preview && (!url || !/^test[a-z0-9_]*$/.test(schema) || url === env.DATABASE_URL);
  return { schema, url: previewBlocked ? undefined : url, previewBlocked };
}
