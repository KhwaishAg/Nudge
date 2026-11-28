import { readFileSync } from "node:fs";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL first (see .env.example)");
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query(readFileSync("db/schema.sql", "utf8"));
  await client.end();
  console.log("✓ Database schema is ready");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
