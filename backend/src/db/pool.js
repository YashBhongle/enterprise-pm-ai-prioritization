import pg from "pg";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is required");
}

const useSsl =
  connectionString.includes("sslmode=require") ||
  connectionString.includes("neon.tech");

export const pool = new Pool({
  connectionString,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

/**
 * Execute a parameterized SQL query against the connection pool.
 */
export function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Run a series of database queries inside an atomic transaction.
 */
export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
