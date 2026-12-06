"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, MailCheck, MailOpen, RefreshCw } from "lucide-react";
import { AddJobModal } from "./AddJobModal";
import { Drawer } from "./Drawer";
import { Shell } from "./Shell";
import { Button, cx, fmtDateTime } from "./ui";
import { useJobs, type JobRow } from "./useJobs";
import { gmailLink } from "@/lib/gmail-link";

type Mail = { id:string; gmail_msgid:string|null; job_id:string|null; from_addr:string|null; subject:string|null; snippet:string|null; received_at:string|null; kind:string; needs_review:boolean; company:string|null; job_title:string|null };
type InboxData = { messages:Mail[]; newCount:number; unmatched:number; lastSync:string|null };
export type InboxTab = "unread"|"read"|"unmatched";
const TABS: { key:InboxTab; label:string; hint:string }[] = [
  { key:"unread", label:"Matched · not read", hint:"Linked to a job and not marked read yet." },
  { key:"read", label:"Matched · read", hint:"Linked to a job and already read." },
  { key:"unmatched", label:"Unmatched", hint:"Job-related, but not linked to a job yet. Link it or dismiss it." },
];
const KIND: Record<string,string> = { applied_ack:"Application receipt", assessment:"Assessment", interview:"Interview", offer:"Offer", rejection:"Rejection", other:"Other" };

export function InboxPage({ initial, slackThread, gmailAccount }: { initial: JobRow[]; slackThread?: string; gmailAccount?: string }) {
  const { jobs, reload, patchJob, patchReferral } = useJobs(initial);
  const params = useSearchParams(); const router = useRouter();
  const urlTab = params.get("tab");
  const [tab,setTab]=useState<InboxTab>(urlTab==="read"||urlTab==="unmatched" ? urlTab : "unread");
  const [data,setData]=useState<InboxData|null>(null);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [openId,setOpenId]=useState<string|null>(null);
  const [adding,setAdding]=useState(false);
  const refresh=useCallback(async () => {
    const r=await fetch("/api/emails",{cache:"no-store"});
    if (r.status===401) { window.location.href="/login"; return null; }
    if (!r.ok) throw new Error("Couldn’t load the inbox.");
    const d:InboxData=await r.json(); setData(d); return d;
  },[]);
  useEffect(() => { refresh().catch(() => setError("Couldn’t load the inbox. Reload the page to try again.")); },[refresh]);
  function choose(t:InboxTab) { setTab(t); router.replace(`/inbox?tab=${t}`, { scroll:false }); }
  async function perform(key:string, fn:()=>Promise<void>) {
    setBusy(key);setError("");setNotice("");
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(""); }
  }
  async function patch(id:string, changes:{job_id?:string;needs_review?:boolean}, done:string) {
    await perform(id,async () => {
      const r=await fetch(`/api/emails/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(changes)});
      if (!r.ok) throw new Error((await r.json().catch(()=>({}))).error || "Couldn’t update this email.");
      await refresh(); setNotice(done);
    });
  }
  const check=()=>perform("sync",async () => {
    const r=await fetch("/api/emails/sync",{method:"POST"});
    const result=await r.json().catch(()=>({}));
    await refresh(); await reload();
    if (!r.ok) throw new Error(result.error || "Gmail did not respond.");
    setNotice(`Checked ${result.scanned} emails · ${result.inserted} new · ${result.matched} matched · ${result.changed} stage updates`);
  });
  const groups=useMemo(() => {
    const m=data?.messages ?? [];
    return { unread:m.filter((x)=>x.job_id && x.needs_review), read:m.filter((x)=>x.job_id && !x.needs_review), unmatched:m.filter((x)=>!x.job_id && x.needs_review) };
  },[data]);
  const shown=groups[tab];
  const active=jobs.filter((j)=>!j.archived);
  const open=jobs.find((j)=>j.id===openId);
  return <Shell onAdd={()=>setAdding(true)} slackThread={slackThread}>
    <main className="mx-auto max-w-[1100px] px-4 sm:px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Inbox</h1>
          <p className="text-sm text-slate-500">Job emails from Gmail (read-only) · last check {data?.lastSync ? fmtDateTime(data.lastSync) : "not recorded"}</p>
        </div>
        <Button variant="primary" disabled={Boolean(busy)} onClick={check} data-testid="inbox-check"><RefreshCw className={cx("size-4",busy==="sync" && "animate-spin")} />{busy==="sync" ? "Checking Gmail…" : "Check Gmail"}</Button>
      </div>
      {notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-5 inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="Email sections">
        {TABS.map((t)=><button key={t.key} role="tab" aria-selected={t.key===tab} data-testid={`inbox-tab-${t.key}`} onClick={()=>choose(t.key)}
          className={cx("rounded-lg px-3 py-1.5 text-sm font-medium",tab===t.key?"bg-indigo-600 text-white":"text-slate-600 hover:bg-slate-50")}>
          {t.label} <span className={cx("ml-1 text-xs",tab===t.key?"text-indigo-100":"text-slate-400")}>{data ? groups[t.key].length : "–"}</span>
        </button>)}
      </div>
      <p className="mt-2 text-xs text-slate-500">{TABS.find((t)=>t.key===tab)?.hint}</p>
      {!data && !error && <p className="mt-4 text-sm text-slate-500">Loading emails…</p>}
      {data && shown.length===0 && <p className="mt-4 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Nothing here.</p>}
      <div className="mt-4 space-y-3">
        {shown.map((m)=>{ const link=gmailLink(m.gmail_msgid,gmailAccount); return <article key={m.id} data-testid="inbox-mail" className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{KIND[m.kind] ?? m.kind}{m.company ? ` · ${m.company}` : ""}</p>
              <h3 className="break-words font-medium">{m.subject || "(No subject)"}</h3>
              <p className="break-words text-xs text-slate-500">{m.from_addr} · {fmtDateTime(m.received_at)}</p>
            </div>
            {link && <a href={link} target="_blank" rel="noreferrer" data-testid="open-in-gmail" className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"><ExternalLink className="size-3.5" />Open in Gmail</a>}
          </div>
          <p className="my-2 break-words text-sm text-slate-700">{m.snippet}</p>
          <div className="flex flex-wrap gap-2">
            {m.job_id ? <Button size="sm" onClick={()=>setOpenId(m.job_id)}>{m.company || "Open job"}{m.job_title ? ` — ${m.job_title}` : ""}</Button> :
              <select aria-label={`Link ${m.subject || "email"} to job`} value="" disabled={Boolean(busy)} onChange={(e)=>{if(e.target.value) patch(m.id,{job_id:e.target.value},"Email linked to the job. Its application stage was not changed.");}}
                className="max-w-full rounded-lg border border-slate-200 px-2 text-xs">
                <option value="">Link to a job…</option>{active.map((j)=><option key={j.id} value={j.id}>{j.company} — {j.title}</option>)}
              </select>}
            {m.job_id && m.needs_review && <Button size="sm" disabled={Boolean(busy)} onClick={()=>patch(m.id,{needs_review:false},"Marked read.")}><MailCheck className="size-3.5" />Mark read</Button>}
            {m.job_id && !m.needs_review && <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={()=>patch(m.id,{needs_review:true},"Marked not read.")}><MailOpen className="size-3.5" />Mark not read</Button>}
            {!m.job_id && <Button size="sm" disabled={Boolean(busy)} onClick={()=>patch(m.id,{needs_review:false},"Dismissed.")}>Dismiss</Button>}
          </div>
        </article>; })}
      </div>
      {data && data.messages.length>=500 && <p className="mt-3 text-xs text-slate-500">Showing the newest 500 messages.</p>}
    </main>
    {open && <Drawer job={open} onClose={()=>setOpenId(null)} onPatch={patchJob} onPatchReferral={patchReferral} reload={reload} />}
    {adding && <AddJobModal onClose={()=>setAdding(false)} onAdded={async (id)=>{ setAdding(false); await reload(); setOpenId(id); }} />}
  </Shell>;
}
