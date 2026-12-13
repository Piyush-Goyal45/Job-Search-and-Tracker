import { NextResponse } from "next/server";
import { z } from "zod";
import { autofillAuth } from "@/lib/autofill-auth";
import { savedAnswers } from "@/lib/answers";

export const dynamic = "force-dynamic";

const S = z.object({ questions: z.array(z.object({ id: z.string().min(1).max(80), question: z.string().trim().min(2).max(2000) })).min(1).max(40) });

/** Saved answers only, never the AI: fills the fields you had to type yourself on an earlier application. */
export async function POST(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const p = S.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ error: "Invalid questions" }, { status: 400 });
  const found = await savedAnswers(p.data.questions);
  return NextResponse.json({ answers: p.data.questions.flatMap((q) => found.has(q.id) ? [{ id: q.id, answer: found.get(q.id)! }] : []) });
}
