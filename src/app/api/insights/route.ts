import { NextResponse } from "next/server";
import { getInsights } from "@/lib/insights";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getInsights());
}
