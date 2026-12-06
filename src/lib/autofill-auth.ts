import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "./auth";
import { checkExtensionToken } from "./settings";
/** Extension calls carry a Bearer token from Settings; the dashboard itself uses its session cookie. */
export async function autofillAuth(req: Request) {
  if (await checkExtensionToken(req.headers.get("authorization"))) return null;
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1);
  if (await verifySession(cookie)) return null;
  return NextResponse.json({ error: "Not authorized. Paste a fresh extension token from Settings." }, { status: 401 });
}
