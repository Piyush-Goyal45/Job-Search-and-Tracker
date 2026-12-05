import { NextResponse } from "next/server";
import { checkCredentials, createSession, SESSION_COOKIE } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const user = String(body.username ?? ""), pass = String(body.password ?? "");
  if (!checkCredentials(user, pass)) {
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "Wrong username or password" }, { status: 401 });
  }
  const { token, maxAge } = await createSession(user.trim().toLowerCase());
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIE, path: "/", maxAge });
  return res;
}
