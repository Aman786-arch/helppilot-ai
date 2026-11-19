/** Validate without echoing a URL, password, or parser error into logs. */
export function requireDatabaseUrl(value: string | undefined, production = false): string {
  if (!value?.trim()) throw new Error("DATABASE_URL is required only for enabled backend database operations");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.hostname.endsWith(".invalid")) {
    throw new Error("DATABASE_URL must identify a dedicated PostgreSQL database");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((!local || production) && url.searchParams.get("sslmode") !== "verify-full") {
    throw new Error("Non-local or production PostgreSQL connections require sslmode=verify-full");
  }
  return value;
}
