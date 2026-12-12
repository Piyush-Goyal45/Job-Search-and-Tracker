"use client";
import { CircleDollarSign, Radar, Send, Target } from "lucide-react";
import type { Insights } from "@/lib/insights";
import { Shell } from "./Shell";
import { cx, fmtDateTime, todayIST } from "./ui";

const usd = (n: number | null) => (n === null ? "—" : n === 0 ? "$0" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const ACCOUNT: Record<string, string> = { company: "Company Treg", personal: "Personal Treg" };

function Card({ title, icon: Icon, children, testid, right }: { title: string; icon: typeof Radar; children: React.ReactNode; testid: string; right?: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" data-testid={testid}>
      <div className="mb-3 flex items-center gap-2"><Icon className="size-4 text-indigo-600" /><h2 className="font-semibold">{title}</h2>{right && <div className="ml-auto">{right}</div>}</div>
      {children}
    </section>
  );
}
function Kpi({ label, value, sub, testid }: { label: string; value: React.ReactNode; sub?: React.ReactNode; testid?: string }) {
  return <div className="rounded-xl bg-slate-50 px-3 py-2.5" data-testid={testid}><p className="text-xs font-medium text-slate-500">{label}</p><p className="text-2xl font-semibold tabular-nums leading-tight">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>;
}

/** Rules v4 scorecard: are we finding 15–25 verified fits a day, which sources earn them, what outreach went out, what Treg cost. */
export function SourcesPage({ data, slackThread }: { data: Insights; slackThread?: string }) {
  const { target, sources, outreach, spend, runs } = data;
  const today = todayIST();
  const status = target.today < target.min ? "short" : target.today <= target.max ? "met" : "overflow";
  const max = Math.max(target.max, ...target.days.map((d) => d.fits), 1);
  const goalPx = (target.min / max) * 96;
  return (
    <Shell onAdd={() => { window.location.href = "/"; }} slackThread={slackThread}>
      <div className="mb-4">
        <h1 className="text-xl font-semibold">Sources</h1>
        <p className="text-sm text-slate-500">Where verified best-fit jobs come from, what outreach went out, and what Treg cost. A verified fit is open, matches your stack and fits your experience.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Daily target" icon={Target} testid="target-card" right={<span data-testid="target-status" className={cx("rounded-full px-2 py-0.5 text-xs font-semibold",
          status === "short" ? "bg-amber-100 text-amber-900" : status === "met" ? "bg-emerald-100 text-emerald-800" : "bg-indigo-100 text-indigo-800")}>
          {status === "short" ? `${target.min - target.today} short today` : status === "met" ? "On target" : "Above target"}</span>}>
          <div className="grid grid-cols-2 gap-2">
            <Kpi label="Verified fits today" value={<span data-testid="target-today">{target.today}</span>} sub={`Goal ${target.min}–${target.max} a day`} />
            <Kpi label="Last 14 days" value={target.days.reduce((a, d) => a + d.fits, 0)} sub={(() => { const n = target.days.filter((d) => d.fits >= target.min).length; return `${n} day${n === 1 ? "" : "s"} on target`; })()} />
          </div>
          <div className="relative mt-4 flex h-28 items-end gap-1" role="img" aria-label={`Verified fits per day: ${target.days.map((d) => d.fits).join(", ")}`} data-testid="target-chart">
            <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-emerald-500/70" style={{ bottom: `${goalPx + 14}px` }} title={`Goal: ${target.min}`} />
            {target.days.map((d) => (
              <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.fits}`}>
                <span className="text-[10px] tabular-nums text-slate-600">{d.fits || ""}</span>
                <div className={cx("w-full rounded-t", !d.fits ? "bg-slate-200" : d.fits >= target.min ? "bg-emerald-500" : "bg-amber-400", d.day === today && "ring-2 ring-indigo-500")} style={{ height: d.fits ? `${Math.max(5, (d.fits / max) * 96)}px` : "3px" }} />
                <span className={cx("text-[10px] leading-none", d.day === today ? "font-semibold text-indigo-700" : "text-slate-400")}>{Number(d.day.slice(8))}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Outreach" icon={Send} testid="outreach-card">
          <div className="grid grid-cols-2 gap-2">
            <Kpi label="Hiring contacts" value={outreach.hiring_contacts} sub={`${outreach.emails_found} with a work email`} testid="kpi-hiring" />
            <Kpi label="Messages sent" value={outreach.sent} sub={`${outreach.contacts} contacts found`} testid="kpi-sent" />
            <Kpi label="Replies" value={outreach.replied} sub={outreach.sent ? `${Math.round((100 * outreach.replied) / outreach.sent)}% of sent` : "—"} />
            <Kpi label="Referred" value={outreach.referred} sub={outreach.due ? <span className="font-medium text-rose-700">{outreach.due} follow-up{outreach.due > 1 ? "s" : ""} due</span> : "No follow-ups due"} testid="kpi-referred" />
          </div>
        </Card>

        <Card title="Treg spend" icon={CircleDollarSign} testid="spend-card">
          <div className="grid grid-cols-2 gap-2">
            <Kpi label="Today" value={<span data-testid="spend-today">{usd(spend.today)}</span>} />
            <Kpi label="This month" value={<span data-testid="spend-month">{usd(spend.month)}</span>} sub={`${spend.calls_month} calls`} />
          </div>
          <ul className="mt-3 space-y-1 text-sm" data-testid="spend-accounts">
            {spend.by_account.map((a) => <li key={a.account} className="flex justify-between"><span>{ACCOUNT[a.account] ?? a.account}</span><span className="tabular-nums">{usd(a.usd)} · {a.calls} calls</span></li>)}
            {spend.by_workstream.length > 0 && <li className="pt-1 text-xs text-slate-500">By work: {spend.by_workstream.map((w) => `${w.workstream} ${usd(w.usd)}`).join(" · ")}</li>}
            {spend.unknown_month > 0 && <li className="text-xs text-amber-800" data-testid="spend-unknown">{spend.unknown_month} call{spend.unknown_month > 1 ? "s" : ""} this month had no charge reported (counted as unknown, not $0)</li>}
          </ul>
        </Card>
      </div>

      <div className="mt-4 space-y-4">
      <Card title="Source scorecard · last 30 days" icon={Radar} testid="scorecard">
        {!sources.length ? <p className="text-sm text-slate-500">No runs recorded yet. The next scrape fills this in.</p> : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[640px] text-sm" data-testid="scorecard-table">
              <thead><tr className="border-b border-slate-200 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-2">Source</th><th className="px-2 text-right">Found</th><th className="px-2 text-right">Added</th><th className="px-2 text-right">Verified fits</th>
                <th className="px-2 text-right">Ready now</th><th className="px-2 text-right">Applied</th><th className="px-2 text-right">Responses</th><th className="px-2 text-right">Treg cost</th><th className="pl-2 text-right">Per verified fit</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {sources.map((s) => (
                  <tr key={s.source} data-testid="scorecard-row" data-source={s.source}>
                    <td className="py-2 pr-2 font-medium">{s.source}</td>
                    <td className="px-2 text-right tabular-nums text-slate-600">{s.found || "—"}</td>
                    <td className="px-2 text-right tabular-nums">{s.added}</td>
                    <td className="px-2 text-right tabular-nums font-semibold text-emerald-700">{s.verified}</td>
                    <td className="px-2 text-right tabular-nums">{s.ready}</td>
                    <td className="px-2 text-right tabular-nums">{s.applied}</td>
                    <td className="px-2 text-right tabular-nums">{s.responses}</td>
                    <td className="px-2 text-right tabular-nums">{s.cost_usd === null ? "free" : usd(s.cost_usd)}</td>
                    <td className="pl-2 text-right tabular-nums">{s.cost_per_verified === null ? (s.cost_usd === null && s.verified ? "$0" : "—") : usd(s.cost_per_verified)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">Small numbers show workflow gaps, not which channel works. Compare sources after 2–3 weeks of runs.</p>
      </Card>

      <Card title="Recent runs" icon={Target} testid="runs-card">
        {!runs.length ? <p className="text-sm text-slate-500">No runs recorded yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm" data-testid="runs-list">
            {runs.map((r) => (
              <li key={r.run_id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
                <span className="font-medium tabular-nums">{r.finished_at ? fmtDateTime(r.finished_at) : r.run_id}</span>
                <span className="text-slate-600"><b className="font-semibold text-slate-800">{r.verified_fits}</b> verified fits</span>
                {r.expanded && <span className="rounded bg-indigo-50 px-1.5 text-xs text-indigo-700">with expansion pass</span>}
                <span className="text-slate-500">Treg {usd(r.cost_usd)}</span>
                {r.errors.length > 0 && <span className="w-full text-xs text-amber-800">{r.errors.slice(0, 3).join(" · ")}{r.errors.length > 3 ? ` · +${r.errors.length - 3} more` : ""}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      </div>
    </Shell>
  );
}
