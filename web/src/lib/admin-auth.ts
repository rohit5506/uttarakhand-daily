import "server-only";

import crypto from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

export const ADMIN_COOKIE_NAME = "ukd_admin_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours

export interface AdminSessionPayload {
  username: string;
  role: "admin";
}

function getAdminConfig(): {
  username: string;
  passwordHash: string;
  sessionSecret: string;
} | null {
  const username = (process.env.ADMIN_USERNAME || "").trim();
  const passwordHash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
  const sessionSecret = (process.env.ADMIN_SESSION_SECRET || "").trim();

  if (!username || !passwordHash || sessionSecret.length < 32) {
    return null;
  }

  return { username, passwordHash, sessionSecret };
}

function timingSafeEqualHex(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length || aHex.length === 0 || aHex.length % 2 !== 0) {
    return false;
  }
  try {
    const aBuf = Buffer.from(aHex, "hex");
    const bBuf = Buffer.from(bHex, "hex");
    if (aBuf.length !== bBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

/**
 * Verify admin username and password using SHA-256 + scrypt + timingSafeEqual.
 * Fails closed (returns false) if any required server env var is missing or malformed.
 */
export function verifyAdminCredentials(username: string, password: string): boolean {
  const config = getAdminConfig();
  if (!config) return false;

  const parts = config.passwordHash.split(":");
  if (parts.length !== 2) return false;
  const [saltHex, expectedHashHex] = parts;
  if (!saltHex || !expectedHashHex || expectedHashHex.length !== 128) {
    return false;
  }

  const inputUserDigest = crypto
    .createHash("sha256")
    .update(username.trim(), "utf8")
    .digest();
  const expectedUserDigest = crypto
    .createHash("sha256")
    .update(config.username, "utf8")
    .digest();

  const usernameMatches = crypto.timingSafeEqual(
    inputUserDigest,
    expectedUserDigest
  );

  let derivedHex = "";
  try {
    derivedHex = crypto.scryptSync(password, saltHex, 64).toString("hex");
  } catch {
    return false;
  }

  const passwordMatches = timingSafeEqualHex(derivedHex, expectedHashHex);
  return usernameMatches && passwordMatches;
}

export async function verifyAdminToken(
  token: string | undefined
): Promise<AdminSessionPayload | null> {
  if (!token) return null;
  const config = getAdminConfig();
  if (!config) return null;

  try {
    const secretKey = new TextEncoder().encode(config.sessionSecret);
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ["HS256"],
    });
    if (
      payload.role !== "admin" ||
      typeof payload.sub !== "string" ||
      !payload.sub
    ) {
      return null;
    }
    return { username: payload.sub, role: "admin" };
  } catch {
    return null;
  }
}

export async function verifyAdminSession(
  tokenOverride?: string
): Promise<AdminSessionPayload | null> {
  if (tokenOverride !== undefined) {
    return verifyAdminToken(tokenOverride);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminToken(token);
}

export const requireAdminSession = cache(
  async (): Promise<AdminSessionPayload | null> => {
    return verifyAdminSession();
  }
);

export async function requireAdminOrRedirect(
  nextPath = "/admin"
): Promise<AdminSessionPayload> {
  const session = await requireAdminSession();
  if (!session) {
    const safeNext = nextPath.startsWith("/admin") ? nextPath : "/admin";
    redirect(`/admin/login?next=${encodeURIComponent(safeNext)}`);
  }
  return session;
}

export async function createAdminSessionCookie(username: string): Promise<void> {
  const config = getAdminConfig();
  if (!config) {
    throw new Error("Admin authentication environment variables are not configured.");
  }

  const secretKey = new TextEncoder().encode(config.sessionSecret);
  const jwt = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(username)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(secretKey);

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
