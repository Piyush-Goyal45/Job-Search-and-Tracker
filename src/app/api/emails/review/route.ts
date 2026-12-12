import { NextResponse } from "next/server";
import { schemaName, sql } from "@/lib/db";

export async function POST() {
  try {
    const [result] = await sql`
      with retried as (
        update ${sql(schemaName)}.emails e set triage_state='pending', triaged_at=null
        where e.triage_state='failed' and nullif(btrim(e.body_text),'') is not null
          and (e.job_id is null or exists(select 1 from ${sql(schemaName)}.jobs j where j.id=e.job_id and not j.archived))
        returning id
      )
      select (select count(*)::int from retried) as retried,
        (select count(*)::int from ${sql(schemaName)}.emails e where e.triage_state='pending'
          and (e.job_id is null or exists(select 1 from ${sql(schemaName)}.jobs j where j.id=e.job_id and not j.archived))) as pending,
        exists(select 1 from ${sql(schemaName)}.meta where key='email_triage_heartbeat'
          and updated_at > now() - interval '70 seconds') as online
    `;
    return NextResponse.json({ queued: result.pending + result.retried, retried: result.retried, online: result.online });
  } catch {
    return NextResponse.json({ error: "Couldn’t queue email reviews. Try again." }, { status: 503 });
  }
}
