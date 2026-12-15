import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { autofillAuth } from "@/lib/autofill-auth";
import { normalizeUrl } from "@/lib/stages";
/** Mark a job Applied from the extension, after you submitted the form yourself. Never moves a job backwards. */
export async function POST(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const p = z.object({ job_id: z.string().uuid(), page_url: z.string().max(2000).optional() }).safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ error: "Invalid job" }, { status: 400 });
  const out = await sql.begin(async (tx) => {
    const [j] = await tx`select stage, url, apply_url, applied_at from jobs where id=${p.data.job_id} and not archived for update`;
    if (!j) return null;
    // Applied on the employer's own site (e.g. Naukri's "Apply on company website"): keep that page as the apply link.
    let page: string | null = null;
    try { page = p.data.page_url && /^https?:/.test(p.data.page_url) ? normalizeUrl(p.data.page_url) : null; } catch { page = null; }
    if (page && j.url && new URL(page).hostname !== new URL(j.url).hostname && (!j.apply_url || j.apply_url === j.url))
      await tx`update jobs set apply_url=${page}, updated_at=now() where id=${p.data.job_id}`;
    const later = ["applied", "screening", "interview", "offer", "rejected", "ghosted"].includes(j.stage);
    let appliedAt = j.applied_at as Date | null;
    if (!later) {
      const [u] = await tx`update jobs set stage='applied', applied_at=coalesce(applied_at, now()), updated_at=now() where id=${p.data.job_id} returning applied_at`;
      appliedAt = u.applied_at;
      await tx`insert into events(job_id,actor,type,detail) values(${p.data.job_id},'extension','stage',${tx.json({ from: j.stage, to: "applied", page: p.data.page_url ?? null })})`;
    }
    return { stage: later ? j.stage : "applied", changed: !later, applied_at: appliedAt };
  });
  return out ? NextResponse.json(out) : NextResponse.json({ error: "Job not found" }, { status: 404 });
}
