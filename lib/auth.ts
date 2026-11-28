import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { one } from "./db";

const COOKIE = "nudge_session";
const MAX_AGE = 60 * 60 * 24 * 14;

export type Workspace = {
  id: string;
  name: string;
  email: string;
  api_key: string;
  sender_name: string | null;
  created_at: Date;
};

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (16+ chars)");
  return new TextEncoder().encode(s);
}

export function newApiKey() {
  return `ndg_${randomBytes(20).toString("hex")}`;
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function startSession(workspaceId: string) {
  const token = await new SignJWT({ wid: workspaceId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function currentWorkspace(): Promise<Workspace | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const wid = payload.wid as string | undefined;
    if (!wid) return null;
    return await one<Workspace>(
      "SELECT id, name, email, api_key, sender_name, created_at FROM workspaces WHERE id = $1",
      [wid]
    );
  } catch {
    return null;
  }
}

export async function requireWorkspace(): Promise<Workspace> {
  const ws = await currentWorkspace();
  if (!ws) redirect("/login");
  return ws;
}

export async function workspaceByApiKey(key: string): Promise<Workspace | null> {
  if (!key || !key.startsWith("ndg_")) return null;
  return one<Workspace>(
    "SELECT id, name, email, api_key, sender_name, created_at FROM workspaces WHERE api_key = $1",
    [key]
  );
}
