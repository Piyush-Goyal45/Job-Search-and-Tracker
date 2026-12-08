import { NextResponse } from "next/server";
import { syncGmail } from "@/lib/gmail-sync";
export const runtime = "nodejs";
export const maxDuration = 120;

let inFlight: ReturnType<typeof syncGmail> | null = null;

export async function POST(req: Request) {
  const origin=req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(req.url).host)
    return NextResponse.json({error:"Check Gmail from the dashboard."},{status:403});
  try {
    if (!inFlight) {
      inFlight = syncGmail().finally(() => { inFlight = null; });
    }
    const result=await inFlight;
    return result ? NextResponse.json(result) : NextResponse.json({error:"Gmail is not configured for this deployment."},{status:503});
  } catch {
    return NextResponse.json({error:"Gmail check did not finish. Try again. Already imported messages won’t duplicate."},{status:502});
  }
}
