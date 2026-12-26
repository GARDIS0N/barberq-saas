import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

declare global {
  var __barberqPool: Pool | undefined;
}

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Set DATABASE_URL in .env.local."
    );
  }
  return url;
}

export function getPool(): Pool {
  if (!globalThis.__barberqPool) {
    globalThis.__barberqPool = new Pool({
      connectionString: getDatabaseUrl(),
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return globalThis.__barberqPool;
}

/**
 * Run a database transaction as service_role (bypasses RLS).
 * Use ONLY for trusted server operations like auth, webhooks, and public sanitized RPCs.
 */
export async function withServiceDb<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE service_role");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Run a database transaction strictly scoped to an authenticated user's JWT subject.
 * Enforces exact PostgreSQL / Supabase RLS policies!
 */
export async function withUserDb<T>(
  userId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    throw new Error("Invalid authenticated user ID");
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE authenticated");
    await client.query(
      `SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`,
      [userId]
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Run a database transaction strictly as anonymous role (enforces anon RLS policies).
 */
export async function withAnonDb<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE anon");
    await client.query(
      `SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true)`
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function queryService<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return withServiceDb((client) => client.query<T>(text, params));
}
