"use client";
import { useEffect, useRef, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { STAGES, verifyReasons, type StageKey } from "@/lib/stages";
import { AddJobModal } from "./AddJobModal";
import { Drawer } from "./Drawer";
import { Shell } from "./Shell";
import { StatStrip } from "./StatStrip";
import { byFit, byReadyFit } from "@/lib/fit";
import { Button, cx, MatchPill, PlatformBadge, relDay } from "./ui";
import { useJobs, type JobRow } from "./useJobs";

const PAGE_SIZE = 25;

function stagePageOffsets(board: HTMLDivElement): number[] {
  const [first, second] = Array.from(board.children) as HTMLElement[];
  if (!first || !second || !board.clientWidth) return [0];
  const stride = second.offsetLeft - first.offsetLeft;
  if (stride <= 0) return [0];
  const columnsPerPage = Math.max(1, Math.round(board.clientWidth / stride));
  const max = board.scrollWidth - board.clientWidth;
  return Array.from({ length: Math.ceil(board.children.length / columnsPerPage) },
    (_, i) => Math.min(max, i * stride * columnsPerPage));
}

export function Board({ initial, slackThread, unmatched = 0 }: { initial: JobRow[]; slackThread?: string; unmatched?: number }) {
  const { jobs, reload, patchJob, patchReferral } = useJobs(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [pages, setPages] = useState<Partial<Record<StageKey, number>>>({});
  const boardRef = useRef<HTMLDivElement>(null);
  const [stagePager, setStagePager] = useState({ page: 0, count: 1 });
  const live = jobs.filter((j) => !j.archived);
  const open = jobs.find((j) => j.id === openId) ?? null;

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const sync = () => {
      const offsets = stagePageOffsets(board);
      const page = offsets.reduce((nearest, left, i) =>
        Math.abs(left - board.scrollLeft) < Math.abs(offsets[nearest] - board.scrollLeft) ? i : nearest, 0);
      setStagePager((prev) => prev.page === page && prev.count === offsets.length ? prev : { page, count: offsets.length });
    };
    const observer = new ResizeObserver(sync);
    observer.observe(board);
    board.addEventListener("scroll", sync, { passive: true });
    sync();
    return () => { observer.disconnect(); board.removeEventListener("scroll", sync); };
  }, []);

  function moveStagePage(page: number) {
    const board = boardRef.current;
    if (!board) return;
    const offsets = stagePageOffsets(board);
    board.scrollTo({ left: offsets[Math.max(0, Math.min(offsets.length - 1, page))] });
  }

  return (
    <Shell onAdd={() => setAdding(true)} slackThread={slackThread}>
      <StatStrip jobs={jobs} unmatched={unmatched} onSelect={(k) => { window.location.href = k === "mail" ? "/inbox?tab=action" : `/?view=${k}`; }} />
      <h1 className="text-2xl font-semibold tracking-tight mb-1">Board</h1>
      <p className="text-sm text-slate-500 mb-3">Drag a card to another column or open it to change its stage.</p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
      <nav aria-label="Board stage pages" className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" aria-label="Previous stage page" disabled={stagePager.page === 0}
          onClick={() => moveStagePage(stagePager.page - 1)}>← Previous</Button>
        <span className="text-xs tabular-nums text-slate-500" aria-live="polite">Stages · {stagePager.page + 1} of {stagePager.count}</span>
        <Button type="button" size="sm" aria-label="Next stage page" disabled={stagePager.page + 1 >= stagePager.count}
          onClick={() => moveStagePage(stagePager.page + 1)}>Next →</Button>
      </nav>
      <label className="inline-flex items-center gap-2 text-sm">
        Jump to stage
        <select className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
          value="" onChange={(e) => {
            const heading = document.getElementById(`board-stage-${e.target.value}`);
            const board = boardRef.current;
            const column = heading?.closest<HTMLElement>("[data-board-stage]");
            heading?.focus({ preventScroll: true });
            if (board && column) board.scrollTo({ left: column.offsetLeft });
          }}>
          <option value="" disabled>Choose a stage</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
      </div>
      <div ref={boardRef} className="relative flex min-w-0 items-start gap-3 overflow-x-auto p-1 pb-4" data-testid="board">
        {STAGES.map((s) => {
          const col = live.filter((j) => j.stage === s.key).sort(s.key === "ready" ? byReadyFit : byFit);
          const lastPage = Math.max(1, Math.ceil(col.length / PAGE_SIZE));
          const page = Math.min(pages[s.key] ?? 1, lastPage);
          const start = (page - 1) * PAGE_SIZE;
          const setPage = (next: number) => setPages((p) => ({ ...p, [s.key]: next }));
          return (
            <div key={s.key} data-testid={`col-${s.key}`} data-board-stage
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); const j = jobs.find((x) => x.id === id); if (j && j.stage !== s.key) patchJob(id, { stage: s.key }, `Moved to ${s.label}`); }}
              className={cx("w-full min-w-0 shrink-0 rounded-2xl p-2 transition md:w-[calc((100%_-_0.75rem)/2)] lg:w-[calc((100%_-_1.5rem)/3)] xl:w-[calc((100%_-_2.25rem)/4)]",
                over === s.key ? "bg-indigo-100/70 ring-2 ring-indigo-300"
                  : s.key === "verify" ? "bg-fuchsia-50/90 ring-1 ring-fuchsia-300"
                  : "bg-slate-100/80")}>
              <div className="flex items-center justify-between px-2 py-1.5">
                <h2 id={`board-stage-${s.key}`} tabIndex={-1} className={cx("inline-flex scroll-mt-20 items-center gap-2 text-sm font-semibold", s.key === "verify" && "text-fuchsia-900")}><span className={cx("size-2 rounded-full", s.dot)} />{s.label}</h2>
                <span className={cx("text-xs", s.key === "verify" ? "font-semibold text-fuchsia-700" : "text-slate-500")}>{col.length}</span>
              </div>
              {lastPage > 1 && <nav aria-label={`${s.label} card pages`} className="flex flex-wrap items-center justify-between gap-1 px-1 pb-2">
                <Button type="button" size="sm" aria-label={`Previous ${s.label} page`} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span className="text-xs text-slate-500" aria-live="polite">{start + 1}–{Math.min(start + PAGE_SIZE, col.length)} of {col.length}</span>
                <Button type="button" size="sm" aria-label={`Next ${s.label} page`} disabled={page === lastPage} onClick={() => setPage(page + 1)}>Next</Button>
              </nav>}
              <div key={page} data-testid={`col-cards-${s.key}`} className="min-h-24 space-y-2 p-1">
                {col.slice(start, start + PAGE_SIZE).map((j) => {
                  const checks = verifyReasons(j.title, j.stage);
                  return (
                  <div key={j.id} draggable data-testid="board-card" data-company={j.company}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", j.id); e.dataTransfer.effectAllowed = "move"; }}
                    onClick={() => setOpenId(j.id)}
                    className={cx("cursor-grab active:cursor-grabbing rounded-xl bg-white p-3 shadow-sm ring-1 hover:ring-indigo-300", j.stage === "verify" ? "ring-fuchsia-300" : "ring-slate-200")}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold text-sm leading-tight">{j.company}</p><MatchPill pct={j.match_pct} />
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{j.title}</p>
                    {checks.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {checks.map((c) => (
                          <span key={c} data-testid="verify-reason" className="inline-flex items-center gap-1 rounded-full bg-fuchsia-100 px-2 py-0.5 text-[10px] font-medium text-fuchsia-900 ring-1 ring-inset ring-fuchsia-300">
                            <ShieldAlert className="size-2.5 shrink-0" />{c}
                          </span>
                        ))}
                      </div>
                    )}
                    {j.stage === "blocked" && j.blocked_reason && <p className="mt-1 text-xs text-orange-800">{j.blocked_reason}</p>}
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                      <PlatformBadge platform={j.platform} />
                      {j.follow_up_at && <span>{j.stage === "blocked" ? "retry" : "follow-up"} {relDay(j.follow_up_at)}</span>}
                    </div>
                  </div>
                  );
                })}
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
