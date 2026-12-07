import { NextResponse } from "next/server";
import { newExtensionToken, revokeExtensionToken } from "@/lib/settings";
/** Adds a token for one more browser. Existing tokens keep working. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as { name?: string };
  return NextResponse.json(await newExtensionToken(body.name));
}
/** Disconnects one browser's token: DELETE /api/settings/token?id=… */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  return (await revokeExtensionToken(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Token not found" }, { status: 404 });
}
