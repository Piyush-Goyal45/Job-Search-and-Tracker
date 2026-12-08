"use client";
import { AlarmClock, Inbox, Rocket, Send, ShieldAlert, Sparkles } from "lucide-react";
import { TERMINAL_STAGES } from "@/lib/stages";
import { cx, todayIST } from "./ui";
import type { JobRow } from "./useJobs";

export type StatKey = "ready" | "verify" | "applied" | "process" | "due" | "mail";
export function statValues(jobs: JobRow[], unmatched: number) {
  const live = jobs.filter((j) => !j.archived); const today = todayIST();
  return {
    ready: live.filter((j) => j.stage === "ready").length,
    verify: live.filter((j) => j.stage === "verify").length,
    applied: live.filter((j) => j.stage === "applied").length,
    process: live.filter((j) => ["screening", "interview"].includes(j.stage)).length,
    due: live.filter((j) => j.follow_up_at && j.follow_up_at <= today && !TERMINAL_STAGES.includes(j.stage as never)).length,
    mail: live.reduce((a, j) => a + j.new_emails, 0) + unmatched,
  } as Record<StatKey, number>;
}
const ITEMS: { key: StatKey; label: string; short: string; icon: typeof Rocket; tone: string }[] = [
  { key: "ready", label: "Ready to apply", short: "Ready", icon: Rocket, tone: "text-emerald-600 bg-emerald-50" },
  { key: "verify", label: "To verify", short: "Verify", icon: ShieldAlert, tone: "text-fuchsia-700 bg-fuchsia-50" },
  { key: "applied", label: "Applied", short: "Applied", icon: Send, tone: "text-sky-600 bg-sky-50" },
  { key: "process", label: "In process", short: "In process", icon: Sparkles, tone: "text-indigo-600 bg-indigo-50" },
  { key: "due", label: "Follow-ups due", short: "Follow-ups", icon: AlarmClock, tone: "text-rose-600 bg-rose-50" },
  { key: "mail", label: "Emails need action", short: "Need action", icon: Inbox, tone: "text-amber-600 bg-amber-50" },
];

/** Slim summary row shown at the top of Home and Board. Scrolls sideways on a phone instead of stacking. */
export function StatStrip({ jobs, unmatched, active, onSelect }: { jobs: JobRow[]; unmatched: number; active?: string; onSelect: (k: StatKey) => void }) {
  const v = statValues(jobs, unmatched);
  return <section data-testid="stats" aria-label="Summary"
    className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-thin sm:mx-0 sm:grid sm:grid-cols-6 sm:overflow-visible sm:px-0">
    {ITEMS.map((s) => (
      <button key={s.key} type="button" data-testid={`stat-${s.key}`} onClick={() => onSelect(s.key)} title={s.label}
        className={cx("flex min-w-[7rem] shrink-0 items-center gap-2 rounded-xl px-2.5 py-1.5 text-left sm:gap-2.5 sm:px-3 sm:py-2 ring-1 shadow-sm transition hover:shadow sm:min-w-0",
          s.key === "verify" && v.verify > 0 ? "bg-fuchsia-50/50" : "bg-white",
          active === s.key ? (s.key === "verify" ? "ring-2 ring-fuchsia-500" : "ring-2 ring-indigo-400")
            : (s.key === "verify" && v.verify > 0 ? "ring-fuchsia-300" : "ring-slate-200"))}>
        <span className={cx("grid size-7 shrink-0 place-items-center rounded-lg", s.tone)}><s.icon className="size-3.5" /></span>
        <span className="min-w-0 leading-tight">
          <span className="block text-lg font-semibold tabular-nums" data-testid={`stat-${s.key}-value`}>{v[s.key]}</span>
          <span className="block truncate text-xs text-slate-500"><span className="lg:hidden">{s.short}</span><span className="hidden lg:inline">{s.label}</span></span>
        </span>
      </button>
    ))}
  </section>;
}
