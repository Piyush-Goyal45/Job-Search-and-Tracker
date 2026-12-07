"use client";
import { useState } from "react";
import { STAGES, type StageKey } from "@/lib/stages";
import { AddJobModal } from "./AddJobModal";
import { Drawer } from "./Drawer";
import { Shell } from "./Shell";
import { StatStrip } from "./StatStrip";
import { byFit, byReadyFit } from "@/lib/fit";
import { Button, cx, MatchPill, PlatformBadge, relDay } from "./ui";
import { useJobs, type JobRow } from "./useJobs";

const PAGE_SIZE = 25;

export function Board({ initial, slackThread, unmatched = 0 }: { initial: JobRow[]; slackThread?: string; unmatched?: number }) {
  const { jobs, reload, patchJob, patchReferral } = useJobs(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [pages, setPages] = useState<Partial<Record<StageKey, number>>>({});
  const live = jobs.filter((j) => !j.archived);
  const open = jobs.find((j) => j.id === openId) ?? null;

  return (
    <Shell onAdd={() => setAdding(true)} slackThread={slackThread}>
      <StatStrip jobs={jobs} unmatched={unmatched} onSelect={(k) => { window.location.href = k === "mail" ? "/inbox?tab=action" : `/?view=${k}`; }} />
      <h1 className="text-2xl font-semibold tracking-tight mb-1">Board</h1>
      <p className="text-sm text-slate-500 mb-3">Drag a card to another column or open it to change its stage.</p>
      <label className="mb-4 inline-flex items-center gap-2 text-sm">
        Jump to stage
        <select className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
          value="" onChange={(e) => {
            const heading = document.getElementById(`board-stage-${e.target.value}`);
            heading?.focus({ preventScroll: true });
            heading?.scrollIntoView({ block: "start" });
          }}>
          <option value="" disabled>Choose a stage</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-1 items-start gap-3 pb-4 md:grid-cols-2 xl:grid-cols-3" data-testid="board">
        {STAGES.map((s) => {
          const col = live.filter((j) => j.stage === s.key).sort(s.key === "ready" ? byReadyFit : byFit);
          const lastPage = Math.max(1, Math.ceil(col.length / PAGE_SIZE));
          const page = Math.min(pages[s.key] ?? 1, lastPage);
          const start = (page - 1) * PAGE_SIZE;
          const setPage = (next: number) => setPages((p) => ({ ...p, [s.key]: next }));
          return (
            <div key={s.key} data-testid={`col-${s.key}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); const j = jobs.find((x) => x.id === id); if (j && j.stage !== s.key) patchJob(id, { stage: s.key }, `Moved to ${s.label}`); }}
              className={cx("min-w-0 rounded-2xl p-2 transition", over === s.key ? "bg-indigo-100/70 ring-2 ring-indigo-300" : "bg-slate-100/80")}>
              <div className="flex items-center justify-between px-2 py-1.5">
                <h2 id={`board-stage-${s.key}`} tabIndex={-1} className="inline-flex scroll-mt-20 items-center gap-2 text-sm font-semibold"><span className={cx("size-2 rounded-full", s.dot)} />{s.label}</h2>
                <span className="text-xs text-slate-500">{col.length}</span>
              </div>
              {lastPage > 1 && <nav aria-label={`${s.label} card pages`} className="flex flex-wrap items-center justify-between gap-1 px-1 pb-2">
                <Button type="button" size="sm" aria-label={`Previous ${s.label} page`} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span className="text-xs text-slate-500" aria-live="polite">{start + 1}–{Math.min(start + PAGE_SIZE, col.length)} of {col.length}</span>
                <Button type="button" size="sm" aria-label={`Next ${s.label} page`} disabled={page === lastPage} onClick={() => setPage(page + 1)}>Next</Button>
              </nav>}
              <div key={page} className="min-h-24 space-y-2 p-1 md:max-h-[32rem] md:overflow-y-auto">
                {col.slice(start, start + PAGE_SIZE).map((j) => (
                  <div key={j.id} draggable data-testid="board-card" data-company={j.company}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", j.id); e.dataTransfer.effectAllowed = "move"; }}
                    onClick={() => setOpenId(j.id)}
                    className="cursor-grab active:cursor-grabbing rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 hover:ring-indigo-300">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold text-sm leading-tight">{j.company}</p><MatchPill pct={j.match_pct} />
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{j.title}</p>
                    {j.stage === "blocked" && j.blocked_reason && <p className="mt-1 text-xs text-orange-800">{j.blocked_reason}</p>}
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                      <PlatformBadge platform={j.platform} />
                      {j.follow_up_at && <span>{j.stage === "blocked" ? "retry" : "follow-up"} {relDay(j.follow_up_at)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {open && <Drawer job={open} onClose={() => setOpenId(null)} onPatch={patchJob} onPatchReferral={patchReferral} reload={reload} />}
      {adding && <AddJobModal onClose={() => setAdding(false)} onAdded={async (id) => { setAdding(false); await reload(); setOpenId(id); }} />}
    </Shell>
  );
}
