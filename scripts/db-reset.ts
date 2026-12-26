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

async function reset() {
  loadEnv();
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run db:reset in production!");
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;`);
    console.log("[db:reset] Local public schema reset. Run pnpm db:migrate && pnpm db:seed next.");
  } finally {
    client.release();
    await pool.end();
  }
}

reset().catch((err) => {
  console.error("[db:reset] Failed:", err);
  process.exit(1);
});
