import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { autofillAuth } from "@/lib/autofill-auth";
import { logEvent } from "@/lib/queries";
import { detectPlatform, normalizeUrl, normCompany, siteJobId } from "@/lib/stages";

export const dynamic = "force-dynamic";

const S = z.object({
  url: z.string().trim().url().max(2000),
  title: z.string().trim().min(1, "Job title is required").max(300),
  company: z.string().trim().min(1, "Company is required").max(200),
  location: z.string().trim().max(200).optional(),
  remote: z.boolean().optional(),
  salary: z.string().trim().max(300).optional(),
  posted: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  jd_text: z.string().max(60000).optional(),
  found: z.enum(["structured", "page", "linkedin", "linkedin-page"]).optional(),
});

/**
 * Save the job posting the extension is looking at (from its "Save this job" button, or before "Mark applied" on a
 * job that isn't tracked yet). Same rules as Add job in the dashboard: one row per link, stage Saved.
 * An existing job with the same link is returned instead of a duplicate, and gains the description if it had none.
 */
export async function POST(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const p = S.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const d = p.data;
  let url: string;
  try { url = normalizeUrl(d.url); } catch { return NextResponse.json({ error: "Invalid job link" }, { status: 400 }); }
  const sj = siteJobId(url);
  const [dup] = await sql`select j.id, j.title, c.name as company, j.stage, j.platform from jobs j left join companies c on c.id = j.company_id
    where j.url = ${url} or j.apply_url = ${url} or (${sj?.id ?? null}::text is not null and j.platform = ${sj?.platform ?? ""} and j.external_id = ${sj?.id ?? null})
    order by j.updated_at desc limit 1`;
  if (dup) {
    if (d.jd_text) await sql`update jobs set jd_text = ${d.jd_text}, updated_at = now() where id = ${dup.id} and coalesce(jd_text, '') = ''`;
    return NextResponse.json({ job: dup, created: false });
  }
  const [co] = await sql`insert into companies (name, name_norm) values (${d.company}, ${normCompany(d.company) || d.company.toLowerCase()})
    on conflict (name_norm) do update set name = companies.name returning id`;
  const platform = detectPlatform(url);
  const [job] = await sql`insert into jobs (company_id, title, platform, url, apply_url, external_id, location, work_mode, salary_text, salary_source_url, posted_at, jd_text, stage, created_by)
    values (${co.id}, ${d.title}, ${platform}, ${url}, ${url}, ${sj?.id ?? null}, ${d.location || null}, ${d.remote ? "Remote" : null},
            ${d.salary || null}, ${d.salary ? url : null}, ${d.posted || null}, ${d.jd_text || null}, 'saved', 'you')
    returning id, title, stage, platform`;
  await logEvent(job.id, "created", { source: "saved from the extension", read_from: d.found ?? null }, "extension");
  return NextResponse.json({ job: { ...job, company: d.company }, created: true }, { status: 201 });
}
