"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Modal } from "./Modal";
import { Button, cx, fmtDateTime } from "./ui";
import type { JobRow } from "./useJobs";

type Mail = { id:string; job_id:string|null; from_addr:string|null; subject:string|null; snippet:string|null; received_at:string|null; kind:string; needs_review:boolean; company:string|null };
type InboxData = { messages:Mail[]; newCount:number; unmatched:number; lastSync:string|null };

export function Inbox({ jobs, initialTab, onClose, onChange, onJob }: {
  jobs:JobRow[]; initialTab:"matched"|"unmatched"; onClose:()=>void;
  onChange:(n:number,u:number)=>Promise<void>; onJob:(id:string)=>void;
}) {
  const [tab,setTab]=useState(initialTab);
  const [data,setData]=useState<InboxData|null>(null);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const refresh=useCallback(async () => {
    const r=await fetch("/api/emails",{cache:"no-store"});
    if (!r.ok) throw new Error("Couldn’t load the inbox.");
    const d:InboxData=await r.json();
    setData(d);
    return d;
  },[]);
  useEffect(() => { refresh().catch(() => setError("Couldn’t load the inbox. Try opening it again.")); },[refresh]);
  const updateCounts=async () => { const d=await refresh(); await onChange(d.newCount,d.unmatched); };
  async function perform(key:string, fn:()=>Promise<void>) {
    setBusy(key);setError("");setNotice("");
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(""); }
  }
  async function patch(id:string, changes:{job_id?:string;needs_review?:boolean}) {
    await perform(id,async () => {
      const r=await fetch(`/api/emails/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(changes)});
      if (!r.ok) throw new Error((await r.json().catch(()=>({}))).error || "Couldn’t update this email.");
      await updateCounts();
      setNotice(changes.job_id ? "Email linked to the job. Its application stage was not changed." : "Email marked reviewed.");
    });
  }
  const check=()=>perform("sync",async () => {
    const r=await fetch("/api/emails/sync",{method:"POST"});
    const result=await r.json().catch(()=>({}));
    await updateCounts();
    if (!r.ok) throw new Error(result.error || "Gmail did not respond.");
    setNotice(`Checked ${result.scanned} emails · ${result.inserted} new · ${result.matched} matched · ${result.changed} stage updates`);
    if (result.inserted > result.matched) setTab("unmatched");
  });
  const active=jobs.filter((j)=>!j.archived);
  const shown=data?.messages.filter((m)=>tab==="matched" ? m.job_id : !m.job_id);
  return <Modal title="Job inbox" onClose={onClose}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-slate-500">Last check {data?.lastSync ? fmtDateTime(data.lastSync) : "not recorded"}</p>
      <Button variant="primary" disabled={Boolean(busy)} onClick={check}><RefreshCw className={cx("size-4",busy==="sync" && "animate-spin")} />{busy==="sync" ? "Checking Gmail…" : "Check Gmail"}</Button>
    </div>
    {notice && <p role="status" className="mt-2 text-sm text-emerald-700">{notice}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
    <div className="my-4 flex gap-2" role="tablist" aria-label="Email matching">
      {(["matched","unmatched"] as const).map((t)=><button key={t} role="tab" aria-selected={t===tab} onClick={()=>setTab(t)}
        className={cx("rounded-lg px-3 py-1.5 text-sm font-medium capitalize",tab===t?"bg-indigo-50 text-indigo-800":"bg-slate-50 text-slate-600")}>
        {t==="matched"?"Matched":"Unmatched"}{t==="unmatched" && data ? ` (${data.unmatched})` : ""}
      </button>)}
    </div>
    {!data && !error && <p className="text-sm text-slate-500">Loading emails…</p>}
    {shown?.length===0 && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No {tab} emails.</p>}
    <div className="space-y-2">
      {shown?.map((m)=><article key={m.id} className="rounded-xl border border-slate-200 p-3">
        <div className="flex items-start justify-between gap-2"><h3 className="break-words font-medium text-sm">{m.subject || "(No subject)"}</h3>
          {m.needs_review && <span className="shrink-0 rounded bg-amber-50 px-2 text-xs text-amber-800">New</span>}
        </div>
        <p className="break-words text-xs text-slate-500">{m.from_addr} · {fmtDateTime(m.received_at)}</p>
        <p className="my-2 break-words text-sm text-slate-700">{m.snippet}</p>
        <div className="flex flex-wrap gap-2">
          {m.job_id ? <Button size="sm" onClick={()=>onJob(m.job_id!)}>{m.company || "Open job"}</Button> :
            <select aria-label={`Link ${m.subject || "email"} to job`} value="" disabled={Boolean(busy)} onChange={(e)=>{if(e.target.value) patch(m.id,{job_id:e.target.value});}}
              className="max-w-full rounded-lg border border-slate-200 px-2 text-xs">
              <option value="">Link to a job…</option>{active.map((j)=><option key={j.id} value={j.id}>{j.company} — {j.title}</option>)}
            </select>}
          {m.needs_review && <Button size="sm" disabled={Boolean(busy)} onClick={()=>patch(m.id,{needs_review:false})}>{m.job_id?"Mark reviewed":"Dismiss"}</Button>}
        </div>
      </article>)}
    </div>
    {data && data.messages.length>=200 && <p className="mt-3 text-xs text-slate-500">Showing the first 200 messages, newest unreviewed first.</p>}
  </Modal>;
}
