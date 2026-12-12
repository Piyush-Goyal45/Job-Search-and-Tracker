// Works in both Edge (middleware) and Node runtimes: Web Crypto only.
const enc = new TextEncoder();
export const SESSION_COOKIE = "cr_session";
const MAX_AGE_S = 60 * 60 * 24 * 30;

function b64url(buf: ArrayBuffer): string {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function createSession(user: string): Promise<{ token: string; maxAge: number }> {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required");
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_S;
  const payload = `${encodeURIComponent(user)}.${exp}`;
  return { token: `${payload}.${await sign(payload, secret)}`, maxAge: MAX_AGE_S };
}

export async function verifySession(token: string | undefined): Promise<string | null> {
  const secret = process.env.SESSION_SECRET;
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [u, exp, sig] = parts;
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return null;
  const expected = await sign(`${u}.${exp}`, secret);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? decodeURIComponent(u) : null;
}

export function checkCredentials(user: string, pass: string): boolean {
  const username = process.env.APP_USERNAME;
  const password = process.env.APP_PASSWORD;
  if (!username || !password || !process.env.SESSION_SECRET) return false;
  return user.trim().toLowerCase() === username.toLowerCase() && pass === password;
}
