import net from "node:net";

const EXACT_PUSH_HOSTS = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
]);

const SUFFIX_PUSH_HOSTS = [
  ".push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
];

function isAllowedPushHostname(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || net.isIP(host) !== 0) {
    return false;
  }
  if (EXACT_PUSH_HOSTS.has(host)) return true;
  return SUFFIX_PUSH_HOSTS.some((suffix) => host.endsWith(suffix));
}

export function isValidPushEndpoint(rawEndpoint: string): boolean {
  if (!rawEndpoint || rawEndpoint.length > 2048) return false;
  try {
    const parsed = new URL(rawEndpoint.trim());
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    return isAllowedPushHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function decodeBase64Url(value: string): Buffer | null {
  if (!value || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  try {
    const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
    const b64 = padded.replace(/-/g, "+").replace(/_/g, "/");
    return Buffer.from(b64, "base64");
  } catch {
    return null;
  }
}

/**
 * Uncompressed P-256 public key must decode to exactly 65 bytes starting with 0x04.
 */
export function isValidP256dhKey(value: string): boolean {
  const buf = decodeBase64Url(value);
  return Boolean(buf && buf.length === 65 && buf[0] === 0x04);
}

/**
 * Web Push auth secret must decode to exactly 16 bytes.
 */
export function isValidAuthSecret(value: string): boolean {
  const buf = decodeBase64Url(value);
  return Boolean(buf && buf.length === 16);
}
