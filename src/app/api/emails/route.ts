import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
export const dynamic = "force-dynamic";

export async function GET() {
  const [inbox] = await sql`
    with visible as (
      select e.id,e.gmail_msgid,e.job_id,e.from_addr,e.subject,e.snippet,e.received_at,e.created_at,e.kind,e.needs_review,c.name as company,j.title as job_title
      from emails e left join jobs j on j.id=e.job_id left join companies c on c.id=j.company_id
      where (e.job_id is null and e.needs_review) or (j.id is not null and not j.archived)
    ), recent as (
      select * from visible order by needs_review desc,received_at desc nulls last,created_at desc limit 500
    )
    select coalesce((select json_agg(recent order by needs_review desc,received_at desc nulls last,created_at desc) from recent),'[]') as messages,
      (select count(*)::int from visible where needs_review) as new_count,
      (select count(*)::int from visible where job_id is null and needs_review) as unmatched,
      (select value from meta where key='gmail_last_sync') as last_sync`;
  return NextResponse.json({messages:inbox.messages,newCount:inbox.new_count,unmatched:inbox.unmatched,lastSync:inbox.last_sync});
}
