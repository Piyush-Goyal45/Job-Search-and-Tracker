// Writes application answers as Vishal, from his saved profile + master-resume facts + the job description.
import { sql } from "./db";
import { complete } from "./llm";
import { allSettings, getAI, getProfile, type Profile } from "./settings";

export type Question = { id: string; question: string; max_length?: number | null; options?: string[] | null };
export type Answer = { id: string; answer: string; warning?: string };

import { dncViolations } from "./dnc";
export { dncViolations };

function profileText(p: Profile) {
  const rows: [string, string][] = [
    ["Name", p.full_name], ["Email", p.email], ["Phone", p.phone], ["Current city", p.city], ["LinkedIn", p.linkedin], ["GitHub", p.github], ["Portfolio", p.portfolio],
    ["College", p.college], ["Degree", p.degree], ["Graduation year", p.graduation_year], ["CGPA", p.cgpa],
    ["Current company", p.current_company], ["Current title", p.current_title], ["In current title since", p.current_title_since], ["Total experience", p.total_experience],
    ["Notice period", p.notice_period], ["Earliest joining", p.earliest_joining], ["Current CTC (INR/year)", p.current_ctc],
    ["Expected CTC (INR/year)", p.expected_ctc + (p.expected_ctc_only_when_asked ? " (state only when the question asks for it)" : "")],
    ["Relocation", p.relocation], ["Work authorization", p.work_authorization], ["Needs visa sponsorship", p.needs_sponsorship],
    ["Gender", p.gender], ["Disability", p.disability], ["Why I'm looking to change jobs", p.why_change], ["Other notes", p.extra_notes],
  ];
  return rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
}

export const SYSTEM = `You fill in job application questions for the candidate described below, writing as the candidate in the first person.
Rules:
- Use ONLY facts from PROFILE and RESUME FACTS. Never invent employers, projects, numbers, dates, tools, certifications or results.
- The resume facts contain a "Do Not Claim" list. Never say the candidate has used those skills. If a question asks about one, say honestly that he hasn't used it in production and mention the closest real experience.
- Sound like a real person: plain, specific, warm, confident. No buzzwords ("passionate", "synergy", "leverage", "dynamic"), no exclamation marks, no em dashes, no generic filler.
- Tie motivation answers to this company's product and this role, using the job description. Mention one concrete, relevant result from the facts.
- Keep within the character limit. Default: 3–5 sentences (about 60–110 words) for open questions; a short phrase or number for factual ones.
- For a question with OPTIONS, answer with exactly one of the option strings, copied verbatim.
- Salary: give current CTC when asked for current; give expected CTC only when the question asks for expected salary. Write amounts the Indian way (e.g. "₹8,00,000 per annum (8 LPA)") unless the field clearly wants a bare number.
- Output JSON only: {"answers":[{"id":"<question id>","answer":"<text>"}]}`;

export async function generateAnswers(jobId: string | null, questions: Question[], pageUrl?: string | null): Promise<{ answers: Answer[]; provider: string; model: string }> {
  if (!questions.length) return { answers: [], provider: "", model: "" };
  const all = await allSettings();
  const [profile, ai] = [await getProfile(all), await getAI(all)];
  if (!profile.resume_facts.trim()) throw new Error("Add your resume facts in Settings first.");
  const [job] = jobId ? await sql`select j.title, j.jd_text, c.name as company from jobs j join companies c on c.id=j.company_id where j.id=${jobId}` : [];
  const system = `${SYSTEM}\n\nPROFILE\n${profileText(profile)}\n\nRESUME FACTS\n${profile.resume_facts.slice(0, 24000)}`;
  const task = (extra = "") => `JOB: ${job ? `${job.title} at ${job.company}` : "unknown (answer generally)"}
JOB DESCRIPTION:
${String(job?.jd_text ?? "").slice(0, 6000) || "(not available)"}

QUESTIONS (JSON):
${JSON.stringify(questions.map((q) => ({ id: q.id, question: q.question, max_characters: q.max_length ?? undefined, options: q.options?.length ? q.options : undefined })))}
${extra}`;
  const ask = async (extra?: string) => {
    const raw = await complete(ai.provider, ai.model, ai.reasoning, system, task(extra), 300 + questions.length * 350);
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("The AI did not return answers. Try again or pick another model in Settings.");
    const parsed = JSON.parse(m[0]) as { answers?: { id: string; answer: string }[] };
    return new Map((parsed.answers ?? []).map((a) => [String(a.id), String(a.answer ?? "").trim()]));
  };
  let got = await ask();
  const bad = questions.filter((q) => dncViolations(got.get(q.id) ?? "", q.question).length);
  if (bad.length) {
    const fix = await ask(`\nIMPORTANT: your previous answers for ${bad.map((q) => q.id).join(", ")} claimed experience the candidate does not have (${[...new Set(bad.flatMap((q) => dncViolations(got.get(q.id) ?? "", q.question)))].join(", ")}). Rewrite them without that claim.`);
    got = new Map([...got, ...[...fix].filter(([id]) => bad.some((q) => q.id === id))]);
  }
  const answers: Answer[] = questions.map((q) => {
    let a = got.get(q.id) ?? "";
    if (q.options?.length) { const hit = q.options.find((o) => o.toLowerCase() === a.toLowerCase()) ?? q.options.find((o) => a.toLowerCase().includes(o.toLowerCase())); a = hit ?? a; }
    if (q.max_length && a.length > q.max_length) a = a.slice(0, q.max_length).replace(/\s+\S*$/, "").replace(/[,;:]$/, "") + ".";
    const v = dncViolations(a, q.question);
    return { id: q.id, answer: a, ...(v.length ? { warning: `Check this: mentions ${v.join(", ")}` } : !a ? { warning: "No answer returned" } : {}) };
  });
  for (const q of questions) {
    const a = answers.find((x) => x.id === q.id)!;
    if (a.answer && !q.options?.length) await sql`insert into answers(job_id, question, answer, source, provider, model, page_url) values (${jobId}, ${q.question}, ${a.answer}, 'ai', ${ai.provider}, ${ai.model}, ${pageUrl ?? null})`;
  }
  return { answers, provider: ai.provider, model: ai.model };
}
