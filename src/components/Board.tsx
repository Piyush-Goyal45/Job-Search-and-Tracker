"use client";
import { useState } from "react";
import { STAGES } from "@/lib/stages";
import { AddJobModal } from "./AddJobModal";
import { Drawer } from "./Drawer";
import { Shell } from "./Shell";
import { StatStrip } from "./StatStrip";
import { byFit, byReadyFit } from "@/lib/fit";
import { cx, MatchPill, PlatformBadge, relDay } from "./ui";
import { useJobs, type JobRow } from "./useJobs";

export function Board({ initial, slackThread, unmatched = 0 }: { initial: JobRow[]; slackThread?: string; unmatched?: number }) {
  const { jobs, reload, patchJob, patchReferral } = useJobs(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const live = jobs.filter((j) => !j.archived);
  const open = jobs.find((j) => j.id === openId) ?? null;

  return (
    <Shell onAdd={() => setAdding(true)} slackThread={slackThread}>
      <StatStrip jobs={jobs} unmatched={unmatched} onSelect={(k) => { window.location.href = k === "mail" ? "/inbox?tab=action" : `/?view=${k}`; }} />
      <h1 className="text-2xl font-semibold tracking-tight mb-1">Board</h1>
      <p className="text-sm text-slate-500 mb-5">Drag a card to another column to change its stage.</p>
      <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-thin" data-testid="board">
        {STAGES.map((s) => {
          const col = live.filter((j) => j.stage === s.key).sort(s.key === "ready" ? byReadyFit : byFit);
          return (
            <div key={s.key} data-testid={`col-${s.key}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); const j = jobs.find((x) => x.id === id); if (j && j.stage !== s.key) patchJob(id, { stage: s.key }, `Moved to ${s.label}`); }}
              className={cx("w-72 shrink-0 rounded-2xl p-2 transition", over === s.key ? "bg-indigo-100/70 ring-2 ring-indigo-300" : "bg-slate-100/80")}>
              <div className="flex items-center justify-between px-2 py-1.5">
                <span className="inline-flex items-center gap-2 text-sm font-semibold"><span className={cx("size-2 rounded-full", s.dot)} />{s.label}</span>
                <span className="text-xs text-slate-500">{col.length}</span>
              </div>
              <div className="space-y-2 min-h-24">
                {col.map((j) => (
                  <div key={j.id} draggable data-testid="board-card" data-company={j.company}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", j.id); e.dataTransfer.effectAllowed = "move"; }}
                    onClick={() => setOpenId(j.id)}
                    className="cursor-grab active:cursor-grabbing rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 hover:ring-indigo-300">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm leading-tight">{j.company}</p><MatchPill pct={j.match_pct} />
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
