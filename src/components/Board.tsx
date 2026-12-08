"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ShieldAlert } from "lucide-react";
import { STAGES, verifyReasons, type StageKey } from "@/lib/stages";
import { AddJobModal } from "./AddJobModal";
import { Drawer } from "./Drawer";
import { Shell } from "./Shell";
import { StatStrip } from "./StatStrip";
import { byFit, byReadyFit } from "@/lib/fit";
import { Button, cx, inputCls, MatchPill, PlatformBadge, relDay } from "./ui";
import { useJobs, type JobRow } from "./useJobs";

const PAGE_SIZE = 20;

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
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const [boardPage, setBoardPage] = useState(1);
  const [q, setQ] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const [stagePager, setStagePager] = useState({ page: 0, count: 1 });
  const live = useMemo(() => {
    const s = q.trim().toLowerCase();
    return jobs.filter((j) => !j.archived && (!s || `${j.company} ${j.title} ${j.location ?? ""} ${j.platform}`.toLowerCase().includes(s)));
  }, [jobs, q]);
  const cols = useMemo(() => Object.fromEntries(
    STAGES.map((s) => [s.key, live.filter((j) => j.stage === s.key).sort(s.key === "ready" ? byReadyFit : byFit)])
  ) as Record<StageKey, JobRow[]>, [live]);
  const totalPages = Math.max(1, ...STAGES.map((s) => Math.ceil(cols[s.key].length / PAGE_SIZE)));
  const curPage = Math.min(boardPage, totalPages);
  const start = (curPage - 1) * PAGE_SIZE;
  const open = jobs.find((j) => j.id === openId) ?? null;

  useEffect(() => { setBoardPage(1); }, [q]);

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
        <div className="relative grow basis-52 max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
          <input className={cx(inputCls, "pl-9 py-1.5 text-sm")} placeholder="Filter board…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter board" data-testid="board-filter" />
        </div>
        <nav aria-label="Board pages" data-testid="board-pager" className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" aria-label="Previous board page" disabled={curPage === 1}
            onClick={() => { setBoardPage(curPage - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Previous</Button>
          <span className="text-xs tabular-nums text-slate-600" aria-live="polite">Page {curPage} of {totalPages} · {PAGE_SIZE}/queue</span>
          <Button type="button" size="sm" aria-label="Next board page" disabled={curPage >= totalPages}
            onClick={() => { setBoardPage(curPage + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Next</Button>
        </nav>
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
      <div ref={boardRef} className="relative flex min-w-0 items-stretch gap-3 overflow-x-auto p-1 pb-4" data-testid="board">
        {STAGES.map((s) => {
          const col = cols[s.key];
          const slice = col.slice(start, start + PAGE_SIZE);
          return (
            <div key={s.key} data-testid={`col-${s.key}`} data-board-stage
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== s.key) setOver(s.key); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((cur) => (cur === s.key ? null : cur)); }}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain") || draggingIdRef.current;
                draggingIdRef.current = null;
                setDraggingId(null);
                if (!id) return;
                const j = jobs.find((x) => x.id === id);
                if (j && j.stage !== s.key) patchJob(id, { stage: s.key }, `Moved to ${s.label}`);
              }}
              className={cx("flex w-full min-w-0 shrink-0 flex-col rounded-2xl p-2 transition md:w-[calc((100%_-_0.75rem)/2)] lg:w-[calc((100%_-_1.5rem)/3)] xl:w-[calc((100%_-_2.25rem)/4)]",
                over === s.key ? "bg-indigo-100/80 ring-2 ring-indigo-400"
                  : s.key === "verify" ? "bg-fuchsia-50/90 ring-1 ring-fuchsia-300"
                  : "bg-slate-100/80")}>
              <div className="flex items-center justify-between px-2 py-1.5">
                <h2 id={`board-stage-${s.key}`} tabIndex={-1} className={cx("inline-flex scroll-mt-20 items-center gap-2 text-sm font-semibold", s.key === "verify" && "text-fuchsia-900")}><span className={cx("size-2 rounded-full", s.dot)} />{s.label}</h2>
                <span className={cx("rounded-full px-2 py-0.5 text-xs tabular-nums", s.key === "verify" ? "bg-fuchsia-100 font-semibold text-fuchsia-800" : "bg-white/80 text-slate-600")}>
                  {col.length > PAGE_SIZE ? `${slice.length ? `${start + 1}–${start + slice.length}` : "0"} / ${col.length}` : col.length}
                </span>
              </div>
              <div key={curPage} data-testid={`col-cards-${s.key}`} className="flex-1 min-h-24 space-y-2 p-1">
                {slice.map((j) => {
                  const checks = verifyReasons(j.title, j.stage);
                  const curResume = j.resumes[0];
                  const isTailored = Boolean(curResume && (/tailor/i.test(curResume.label) || (curResume.filename && curResume.filename !== "vishal_sharma_resume.pdf")));
                  return (
                  <div key={j.id} draggable data-testid="board-card" data-company={j.company}
                    onDragStart={(e) => {
                      draggingIdRef.current = j.id;
                      setDraggingId(j.id);
                      e.dataTransfer.setData("text/plain", j.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => { draggingIdRef.current = null; setDraggingId(null); setOver(null); }}
                    onClick={() => setOpenId(j.id)}
                    className={cx("select-none cursor-grab active:cursor-grabbing rounded-xl bg-white p-3 shadow-sm ring-1 transition hover:ring-indigo-300",
                      j.stage === "verify" ? "ring-fuchsia-300" : "ring-slate-200",
                      draggingId === j.id && "opacity-50 ring-2 ring-indigo-400")}>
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
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <PlatformBadge platform={j.platform} />
                      {curResume && (
                        <span className={cx("rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                          isTailored ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" : "bg-slate-100 text-slate-600")}>
                          {isTailored ? "Tailored CV" : "Original CV"}
                        </span>
                      )}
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
      {totalPages > 1 && (
        <nav aria-label="Board bottom pages" className="mt-2 flex items-center justify-center gap-2">
          <Button type="button" size="sm" disabled={curPage === 1} onClick={() => { setBoardPage(curPage - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Previous page</Button>
          <span className="text-xs tabular-nums text-slate-600">Page {curPage} of {totalPages}</span>
          <Button type="button" size="sm" disabled={curPage >= totalPages} onClick={() => { setBoardPage(curPage + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Next page</Button>
        </nav>
      )}
      {open && <Drawer job={open} onClose={() => setOpenId(null)} onPatch={patchJob} onPatchReferral={patchReferral} reload={reload} />}
      {adding && <AddJobModal onClose={() => setAdding(false)} onAdded={async (id) => { setAdding(false); await reload(); setOpenId(id); }} />}
    </Shell>
  );
}
