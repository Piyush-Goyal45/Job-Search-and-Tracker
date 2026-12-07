import { NextResponse } from "next/server";
import { generateAnswers } from "@/lib/answers";
export const maxDuration = 60;
export async function POST() {
  const t = Date.now();
  try {
    const r = await generateAnswers(null, [{ id: "t", question: "In two sentences, what kind of engineering work are you best at?", max_length: 300 }]);
    if (!r.answers[0]?.answer) throw new Error(r.answers[0]?.warning || "No test answer returned");
    return NextResponse.json({ fallback: r.fallback, ok: true, answer: r.answers[0]?.answer, provider: r.provider, model: r.model, ms: Date.now() - t });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Test failed" }, { status: 502 }); }
}
