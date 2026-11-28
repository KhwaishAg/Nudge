import { readFileSync } from "node:fs";
import { getMigrations } from "better-auth/db/migration";
import { makeAuth } from "../lib/better";
import { pool } from "../lib/db";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first (see .env.example)");
  // 1. Better Auth tables (user, session, account, verification)
  const auth = makeAuth({ next: false });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  // 2. Nudge tables
  await pool().query(readFileSync("db/schema.sql", "utf8"));
  await pool().end();
  console.log("✓ Database schema is ready");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
