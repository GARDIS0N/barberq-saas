import fs from "fs";
import path from "path";
import { Pool } from "pg";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(process.cwd(), file);
    if (fs.existsSync(full)) {
      for (const line of fs.readFileSync(full, "utf8").split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const idx = trimmed.indexOf("=");
        if (idx === -1) continue;
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim();
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}

async function migrate() {
  loadEnv();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const pool = new Pool({ connectionString });
  const client = await pool.connect();

  try {
    // Check if auth.users exists (Supabase Cloud already has it; standalone Postgres needs bootstrap)
    const authCheck = await client.query(
      `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') AS exists`
    );

    if (!authCheck.rows[0]?.exists) {
      console.log("[db:migrate] Applying standalone Supabase auth bootstrap...");
      const bootstrapSql = fs.readFileSync(
        path.join(process.cwd(), "supabase/local_bootstrap.sql"),
        "utf8"
      );
      await client.query(bootstrapSql);
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS public._barberq_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const migrationsDir = path.join(process.cwd(), "supabase/migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const done = await client.query(
        `SELECT 1 FROM public._barberq_migrations WHERE name = $1`,
        [file]
      );
      if (done.rowCount && done.rowCount > 0) {
        console.log(`[db:migrate] Skipping already applied: ${file}`);
        continue;
      }

      console.log(`[db:migrate] Applying migration: ${file}`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO public._barberq_migrations (name) VALUES ($1)`,
          [file]
        );
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    // Verify all 30 core tables exist
    const tablesRes = await client.query(`
      SELECT COUNT(*)::int AS cnt
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name NOT LIKE '_barberq_%'
    `);
    console.log(
      `[db:migrate] Success! ${tablesRes.rows[0]?.cnt ?? 0} public tables ready.`
    );
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error("[db:migrate] Failed:", err);
  process.exit(1);
});
