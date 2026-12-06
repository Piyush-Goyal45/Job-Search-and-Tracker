import { NextResponse } from "next/server";
import { autofillAuth } from "@/lib/autofill-auth";
import { getProfile } from "@/lib/settings";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const { resume_facts: _facts, ...profile } = await getProfile(); // eslint-disable-line @typescript-eslint/no-unused-vars
  return NextResponse.json({ profile });
}
