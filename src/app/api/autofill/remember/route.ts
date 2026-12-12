import { NextResponse } from "next/server";
import { z } from "zod";
import { autofillAuth } from "@/lib/autofill-auth";
import { rememberAnswers } from "@/lib/answers";

export const dynamic = "force-dynamic";

const S = z.object({
  job_id: z.string().uuid().nullable().optional(),
  page_url: z.string().url().max(2000).nullable().optional(),
  answers: z.array(z.object({ question: z.string().trim().min(2).max(2000), answer: z.string().trim().min(1).max(10000) })).min(1).max(60),
});

/** Remember what you typed yourself, so the same question is filled for you next time (sent when you press Mark applied). */
export async function POST(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const p = S.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ error: "Invalid answers" }, { status: 400 });
  const saved = await rememberAnswers(p.data.job_id ?? null, p.data.answers, p.data.page_url ?? null);
  return NextResponse.json({ saved });
}
