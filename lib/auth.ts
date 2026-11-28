import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { one, query } from "./db";
import { getAuth } from "./better";

export type Workspace = {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  api_key: string;
  sender_name: string | null;
  created_at: Date;
};

const COLS = "id, user_id, name, email, api_key, sender_name, created_at";

export function newApiKey() {
  return `ndg_${randomBytes(20).toString("hex")}`;
}

export function isDemoEmail(email: string) {
  return email.toLowerCase() === (process.env.DEMO_EMAIL || "demo@nudge.app").toLowerCase();
}

/** The signed-in workspace (Better Auth session → workspace). Creates one on first sight of a user. */
export async function currentWorkspace(): Promise<Workspace | null> {
  let session;
  try {
    session = await getAuth().api.getSession({ headers: await headers() });
  } catch {
    return null;
  }
  if (!session?.user) return null;
  const { id: userId, email, name } = session.user;
  const existing = await one<Workspace>(`SELECT ${COLS} FROM workspaces WHERE user_id = $1`, [userId]);
  if (existing) return existing;
  // A Better Auth user without a workspace yet (e.g. created elsewhere): give them one.
  const rows = await query<Workspace>(
    `INSERT INTO workspaces (user_id, name, email, api_key, sender_name)
     VALUES ($1,$2,$3,$4,$2) ON CONFLICT (email) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING ${COLS}`,
    [userId, name || email.split("@")[0], email.toLowerCase(), newApiKey()]
  );
  return rows[0] ?? null;
}

export async function requireWorkspace(): Promise<Workspace> {
  const ws = await currentWorkspace();
  if (!ws) redirect("/login");
  return ws;
}

export async function workspaceByApiKey(key: string): Promise<Workspace | null> {
  if (!key || !key.startsWith("ndg_")) return null;
  return one<Workspace>(`SELECT ${COLS} FROM workspaces WHERE api_key = $1`, [key]);
}
