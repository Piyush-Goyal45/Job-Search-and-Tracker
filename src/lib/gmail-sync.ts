import { ImapFlow } from "imapflow";
import PostalMime from "postal-mime";
import { sql } from "./db";
import { identify, mailStage } from "./gmail-rules";

export async function syncGmail() {
  const user = process.env.GMAIL_ADDRESS;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g,"");
  if (!user || !pass) return null;
  const [[last], companyRows, jobRows] = await Promise.all([
    sql`select value from meta where key='gmail_last_sync'`,
    sql`select id, name from companies`,
    sql`select id, company_id, title, external_id from jobs where not archived`,
  ]);
  const started = new Date();
  const lastDate = Date.parse(last?.value ?? "");
  const since = new Date((Number.isFinite(lastDate) ? Math.min(started.getTime(),lastDate) : started.getTime()-18*86400000)-3*86400000);
  const companies = companyRows.map((r) => ({id:String(r.id),name:String(r.name)}));
  const jobs = jobRows.map((r) => ({id:String(r.id),companyId:String(r.company_id),title:String(r.title),externalId:r.external_id ? String(r.external_id) : undefined}));
  const client = new ImapFlow({host:"imap.gmail.com",port:993,secure:true,auth:{user,pass},logger:false,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000});
  // The route reports a generic failure, never IMAP metadata or credentials.
  client.on("error", () => {});
  let scanned=0, inserted=0, matched=0, changed=0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", {readOnly:true});
    try {
      const found = await client.search({gmraw:`after:${since.toISOString().slice(0,10).replaceAll("-","/")} -category:promotions -category:social`}, {uid:true});
      if (!Array.isArray(found)) throw new Error("Gmail search failed");
      scanned=found.length;
      for (let offset=0; offset<found.length; offset+=50) {
        const uids=found.slice(offset,offset+50);
        const headers=await client.fetchAll(uids,{envelope:true,emailId:true},{uid:true});
        const ids=headers.map((h)=>h.emailId).filter((x):x is string=>Boolean(x));
        if (ids.length !== headers.length) throw new Error("Gmail did not return stable message IDs");
        if (!ids.length) continue;
        const seen = new Set((await sql`select gmail_msgid from emails where gmail_msgid = any(${ids}::text[])`).map((x)=>x.gmail_msgid));
        const pending=headers.filter((h)=>!seen.has(h.emailId)).map((h)=>h.uid);
        if (!pending.length) continue;
        const raw=await client.fetchAll(pending,{source:{start:0,maxLength:32768},emailId:true,envelope:true},{uid:true});
        for (const m of raw) {
          if (!m.emailId || !m.source) throw new Error("Incomplete Gmail message");
          const parsed=await PostalMime.parse(m.source);
          const subject=(m.envelope?.subject ?? parsed.subject ?? "").slice(0,500);
          const sender=(m.envelope?.from?.[0]?.address ?? parsed.from?.address ?? "").slice(0,320);
          const body=String(parsed.text || parsed.html?.replace(/<[^>]*>/g," ") || "").replace(/\s+/g," ").trim();
          const fit=identify(sender,subject,body,companies,jobs,parsed.html || "");
          if (!fit) continue;
          const stamp=m.envelope?.date ? new Date(m.envelope.date) : null;
          const received=stamp && Number.isFinite(stamp.getTime()) ? stamp : null;
          await sql.begin(async (tx) => {
            const [job] = fit.jobId ? await tx`select id, stage, applied_at from jobs where id=${fit.jobId} and not archived for update` : [];
            const jobId=job?.id ?? null;
            const [email] = await tx`insert into emails(gmail_msgid,job_id,from_addr,subject,snippet,received_at,kind)
              values (${m.emailId!},${jobId},${sender},${subject},${body.slice(0,280)},${received},${fit.kind})
              on conflict (gmail_msgid) do nothing returning id`;
            if (!email) return;
            inserted++;
            if (!job) return;
            matched++;
            await tx`insert into events(job_id,actor,type,detail) values(${jobId},'gmail','email',${tx.json({subject,kind:fit.kind})})`;
            // Older messages may be collected on a first sync. They must not change a newer application's stage.
            if (job.applied_at && received && received.getTime() < new Date(job.applied_at).getTime()-86400000) return;
            if (!job.applied_at && !["applied","screening","interview"].includes(job.stage) && (fit.kind !== "applied_ack" || !fit.exact)) return;
            const next=mailStage(job.stage,fit.kind);
            if (!next) return;
            await tx`update jobs set stage=${next}, updated_at=now(), applied_at=coalesce(applied_at,case when ${next} in ('applied','screening','interview') then ${received}::timestamptz else null end) where id=${jobId}`;
            await tx`insert into events(job_id,actor,type,detail) values(${jobId},'gmail','stage',${tx.json({from:String(job.stage),to:next})})`;
            changed++;
          });
        }
      }
    } finally { lock.release(); }
    await client.logout();
  } finally { client.close(); }
  const lastSync=started.toISOString();
  await sql`insert into meta(key,value) values ('gmail_last_sync',${lastSync}) on conflict(key) do update set value=greatest(meta.value,excluded.value),updated_at=now()`;
  return {scanned,inserted,matched,changed,lastSync};
}
