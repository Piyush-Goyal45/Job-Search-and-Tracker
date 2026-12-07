import { ImapFlow, type FetchMessageObject } from "imapflow";
import PostalMime from "postal-mime";
import { sql } from "./db";
import { identify, mailStage, triage } from "./gmail-rules";

const MAX_SOURCE = 2_000_000;   // bytes read per message: enough for the full text/HTML of almost any job email
const MAX_HTML = 400_000, MAX_TEXT = 100_000;

type Addr = { name?: string; address?: string };
const addrList = (xs?: Addr[] | Addr) => (Array.isArray(xs) ? xs : xs ? [xs] : [])
  .map((a) => a.name && a.address ? `${a.name} <${a.address}>` : a.address ?? a.name ?? "").filter(Boolean).join(", ").slice(0, 1000) || null;

/** Everything the Gmail-style reader shows. Scripts are stripped; the browser also renders it in a script-free sandbox. */
export async function parseMessage(source: Buffer) {
  const p = await PostalMime.parse(source);
  const html = p.html ? p.html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "").slice(0, MAX_HTML) : null;
  const text = String(p.text || p.html?.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ") || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return {
    subject: p.subject ?? "",
    fromAddr: p.from?.address ?? "", fromName: p.from?.name || null,
    to: addrList(p.to as Addr[]), cc: addrList(p.cc as Addr[]),
    text: text.slice(0, MAX_TEXT), html,
    flat: text.replace(/\s+/g, " "),
    attachments: (p.attachments ?? []).filter((a) => a.disposition !== "inline").slice(0, 20)
      .map((a) => ({ name: a.filename ?? "attachment", type: a.mimeType, size: typeof a.content === "string" ? a.content.length : (a.content as ArrayBuffer)?.byteLength ?? null })),
  };
}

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
  const client = new ImapFlow({host:"imap.gmail.com",port:993,secure:true,auth:{user,pass},logger:false,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:30000});
  // The route reports a generic failure, never IMAP metadata or credentials.
  client.on("error", () => {});
  let scanned=0, inserted=0, matched=0, changed=0, filled=0;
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
        const raw=await client.fetchAll(pending,{source:{start:0,maxLength:MAX_SOURCE},emailId:true,envelope:true},{uid:true});
        for (const m of raw) {
          if (!m.emailId || !m.source) throw new Error("Incomplete Gmail message");
          const msg=await parseMessage(m.source);
          const subject=(m.envelope?.subject ?? msg.subject).slice(0,500);
          const sender=(m.envelope?.from?.[0]?.address ?? msg.fromAddr).slice(0,320);
          const fit=identify(sender,subject,msg.flat,companies,jobs,msg.html || "");
          if (!fit) continue;
          const t=triage(sender,subject,msg.flat);
          const stamp=m.envelope?.date ? new Date(m.envelope.date) : null;
          const received=stamp && Number.isFinite(stamp.getTime()) ? stamp : null;
          // Receipts and noise are settled and need no reading; anything else stays bold until he opens it.
          const unread = !t.certain || t.category === "action" || t.category === "update";
          await sql.begin(async (tx) => {
            const [job] = fit.jobId ? await tx`select id, stage, applied_at from jobs where id=${fit.jobId} and not archived for update` : [];
            const jobId=job?.id ?? null;
            const [email] = await tx`insert into emails(gmail_msgid,job_id,from_addr,from_name,to_addr,cc_addr,subject,snippet,body_text,body_html,attachments,
                received_at,kind,needs_review,category,triage_state,triaged_at)
              values (${m.emailId!},${jobId},${sender},${(m.envelope?.from?.[0]?.name || msg.fromName)?.slice(0,200) ?? null},${msg.to},${msg.cc},${subject},
                ${msg.flat.slice(0,280)},${msg.text},${msg.html},${tx.json(msg.attachments)},${received},${fit.kind},${unread},${t.category},
                ${t.certain ? "rules" : "pending"},${t.certain ? new Date() : null})
              on conflict (gmail_msgid) do nothing returning id`;
            if (!email) return;
            inserted++;
            if (!job) return;
            matched++;
            await tx`insert into events(job_id,actor,type,detail) values(${jobId},'gmail','email',${tx.json({subject,kind:fit.kind,category:t.category})})`;
            // Only settled receipts move a stage here. Interviews, OAs, offers and rejections wait for dot's AI to read the email.
            if (!(t.certain && t.category === "receipt" && fit.kind === "applied_ack")) return;
            // Older messages may be collected on a first sync. They must not change a newer application's stage.
            if (job.applied_at && received && received.getTime() < new Date(job.applied_at).getTime()-86400000) return;
            if (!job.applied_at && !["applied","screening","interview"].includes(job.stage) && !fit.exact) return;
            const next=mailStage(job.stage,fit.kind);
            if (!next) return;
            await tx`update jobs set stage=${next}, updated_at=now(), applied_at=coalesce(applied_at,case when ${next} in ('applied','screening','interview') then ${received}::timestamptz else null end) where id=${jobId}`;
            await tx`insert into events(job_id,actor,type,detail) values(${jobId},'gmail','stage',${tx.json({from:String(job.stage),to:next})})`;
            changed++;
          });
        }
      }
      filled = await backfill(client);
    } finally { lock.release(); }
    await client.logout();
  } finally { client.close(); }
  const lastSync=started.toISOString();
  await sql`insert into meta(key,value) values ('gmail_last_sync',${lastSync}) on conflict(key) do update set value=greatest(meta.value,excluded.value),updated_at=now()`;
  const [{ pending }] = await sql`select count(*)::int as pending from emails where triage_state='pending'`;
  return {scanned,inserted,matched,changed,filled,pending,lastSync};
}

/** Emails saved before 7 Dec only kept a 280-character preview: fetch their full text once and sort them. Never changes a stage. */
async function backfill(client: ImapFlow, limit = 60) {
  const rows = await sql`select id, gmail_msgid, from_addr, subject from emails where body_text is null and gmail_msgid is not null order by received_at desc nulls last limit ${limit}`;
  let n = 0;
  for (const r of rows) {
    const uids = await client.search({ emailId: String(r.gmail_msgid) }, { uid: true });
    if (!Array.isArray(uids) || !uids.length) {   // deleted from Gmail: keep the preview, still sort it by subject
      const t = triage(String(r.from_addr ?? ""), String(r.subject ?? ""), "");
      await sql`update emails set body_text='', category=coalesce(category,${t.category}), triage_state=case when triage_state='pending' then ${t.certain ? "rules" : "pending"} else triage_state end where id=${r.id}`;
      continue;
    }
    const m = await client.fetchOne(String(uids[0]), { source: { start: 0, maxLength: MAX_SOURCE }, envelope: true }, { uid: true }) as FetchMessageObject | false;
    if (!m || !m.source) continue;
    const msg = await parseMessage(m.source);
    const t = triage(String(r.from_addr ?? ""), String(r.subject ?? ""), msg.flat);
    await sql`update emails set from_name=coalesce(from_name,${(m.envelope?.from?.[0]?.name || msg.fromName)?.slice(0,200) ?? null}), to_addr=${msg.to}, cc_addr=${msg.cc},
      body_text=${msg.text}, body_html=${msg.html}, attachments=${sql.json(msg.attachments)},
      category=case when triage_state in ('pending','rules') then ${t.category} else category end,
      needs_review=case when triage_state='pending' and ${t.certain} and ${t.category} in ('receipt','noise') then false else needs_review end,
      triaged_at=case when triage_state='pending' and ${t.certain} then now() else triaged_at end,
      triage_state=case when triage_state='pending' and ${t.certain} then 'rules' else triage_state end
      where id=${r.id}`;
    n++;
  }
  return n;
}
