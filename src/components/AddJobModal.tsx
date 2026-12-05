"use client";
import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { detectPlatform } from "@/lib/stages";
import { Button, cx, inputCls, useToast } from "./ui";

const PLATFORMS = ["LinkedIn", "Naukri", "Indeed", "Glassdoor", "Wellfound", "Instahyre", "Foundit", "Internshala", "Cutshort", "Hirist", "Career site", "Referral", "Other"];

export function AddJobModal({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const [f, setF] = useState({ url: "", company: "", title: "", platform: "", location: "", experience: "", jd_text: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const detected = f.url ? detectPlatform(f.url) : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, platform: f.platform || undefined }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || "Couldn't add the job"); return; }
    toast("Job added to Saved"); onAdded(d.id);
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Add a job">
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <form onSubmit={submit} className="animate-fade-in relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Add a job</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-500" htmlFor="aj-url">Job link *</label>
            <input id="aj-url" className={inputCls} placeholder="https://www.naukri.com/job-listings-…" value={f.url} onChange={set("url")} required autoFocus />
            {detected && <p className="mt-1 text-xs text-slate-500">Platform: <b>{f.platform || detected}</b></p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-500" htmlFor="aj-company">Company *</label><input id="aj-company" className={inputCls} value={f.company} onChange={set("company")} required /></div>
            <div><label className="text-xs font-medium text-slate-500" htmlFor="aj-title">Job title *</label><input id="aj-title" className={inputCls} value={f.title} onChange={set("title")} required /></div>
            <div><label className="text-xs font-medium text-slate-500" htmlFor="aj-loc">Location</label><input id="aj-loc" className={inputCls} value={f.location} onChange={set("location")} /></div>
            <div><label className="text-xs font-medium text-slate-500" htmlFor="aj-exp">Experience asked</label><input id="aj-exp" className={inputCls} placeholder="e.g. 0-2 yrs" value={f.experience} onChange={set("experience")} /></div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500" htmlFor="aj-platform">Platform</label>
            <select id="aj-platform" className={inputCls} value={f.platform} onChange={set("platform")}>
              <option value="">Auto-detect{detected ? ` (${detected})` : ""}</option>
              {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500" htmlFor="aj-jd">Job description (optional, helps dot tailor your resume)</label>
            <textarea id="aj-jd" className={cx(inputCls, "min-h-24")} value={f.jd_text} onChange={set("jd_text")} />
          </div>
        </div>
        {err && <p role="alert" className="mt-3 text-sm text-rose-600" data-testid="add-error">{err}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy} data-testid="add-submit">{busy && <Loader2 className="size-4 animate-spin" />}Add job</Button>
        </div>
      </form>
    </div>
  );
}
