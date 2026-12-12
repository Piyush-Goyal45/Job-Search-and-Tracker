import { sql } from "./db";

/** Rules v4 §5–6: daily target, per-source scorecard, outreach funnel and Treg spend. All read-only. */
export type SourceRow = {
  source: string; recorded?: boolean; had_run?: boolean; found: number; added: number; verified: number; ready: number; applied: number; responses: number;
  cost_usd: number | null; unknown_charges: number; cost_per_verified: number | null;
};
export type Insights = {
  target: { min: number; max: number; today: number; days: { day: string; fits: number }[] };
  sources: SourceRow[];
  outreach: { contacts: number; hiring_contacts: number; emails_found: number; sent: number; replied: number; referred: number; due: number };
  spend: {
    today: number; month: number; unknown_month: number; calls_month: number;
    by_account: { account: string; usd: number; calls: number }[];
    by_workstream: { workstream: string; usd: number; calls: number }[];
  };
  runs: { run_id: string; finished_at: string | null; verified_fits: number; expanded: boolean; cost_usd: number; errors: string[] }[];
};

const IST = "Asia/Kolkata";
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export async function getInsights(): Promise<Insights> {
  // Two small batches: more than a handful of parallel queries can stall behind the Supabase pooler (see db.ts).
  const [days, latest, sourceJobs, found, cost] = await Promise.all([
    sql`select to_char(d, 'YYYY-MM-DD') as day,
          coalesce((select sum(verified_fits) from scrape_runs r where (coalesce(r.finished_at, r.started_at) at time zone ${IST})::date = d), 0)::int as fits
        from generate_series((now() at time zone ${IST})::date - 13, (now() at time zone ${IST})::date, interval '1 day') d order by d`,
    sql`select target_min, target_max from scrape_runs order by coalesce(finished_at, started_at) desc nulls last limit 1`,
    sql`select source,
          count(*)::int as added,
          count(*) filter (where open_status = 'open' and fit_status = 'fit' and experience_status = 'met')::int as verified,
          count(*) filter (where stage = 'ready' and not archived)::int as ready,
          count(*) filter (where applied_at is not null)::int as applied,
          count(*) filter (where stage in ('screening', 'interview', 'offer'))::int as responses
        from jobs where source is not null and created_at > now() - interval '30 days' group by source`,
    sql`select key as source, sum(coalesce((value->>'found')::int, 0))::int as found
        from scrape_runs, jsonb_each(sources) where coalesce(finished_at, started_at) > now() - interval '30 days'
          and value ? 'found' group by key`,
    sql`select source, sum(charge_usd)::float8 as usd, count(*) filter (where charge_usd is null)::int as unknown
        from treg_spend where source is not null and at > now() - interval '30 days' group by source`,
  ]);
  const [outreach, spendTotals, byAccount, byWork, runs] = await Promise.all([
    sql`select count(*)::int as contacts,
          count(*) filter (where kind <> 'referral')::int as hiring_contacts,
          count(*) filter (where email is not null)::int as emails_found,
          count(*) filter (where status in ('sent', 'replied', 'referred', 'no_reply'))::int as sent,
          count(*) filter (where status in ('replied', 'referred'))::int as replied,
          count(*) filter (where status = 'referred')::int as referred,
          count(*) filter (where status = 'sent' and followup_at <= (now() at time zone ${IST})::date)::int as due
        from referrals`,
    sql`select
          coalesce(sum(charge_usd) filter (where (at at time zone ${IST})::date = (now() at time zone ${IST})::date), 0)::float8 as today,
          coalesce(sum(charge_usd) filter (where date_trunc('month', at at time zone ${IST}) = date_trunc('month', now() at time zone ${IST})), 0)::float8 as month,
          count(*) filter (where charge_usd is null and date_trunc('month', at at time zone ${IST}) = date_trunc('month', now() at time zone ${IST}))::int as unknown_month,
          count(*) filter (where date_trunc('month', at at time zone ${IST}) = date_trunc('month', now() at time zone ${IST}))::int as calls_month
        from treg_spend`,
    sql`select account, coalesce(sum(charge_usd), 0)::float8 as usd, count(*)::int as calls from treg_spend
        where date_trunc('month', at at time zone ${IST}) = date_trunc('month', now() at time zone ${IST}) group by account order by usd desc`,
    sql`select workstream, coalesce(sum(charge_usd), 0)::float8 as usd, count(*)::int as calls from treg_spend
        where date_trunc('month', at at time zone ${IST}) = date_trunc('month', now() at time zone ${IST}) group by workstream order by usd desc`,
    sql`select r.run_id, r.finished_at, r.verified_fits, r.expanded, r.errors,
          coalesce((select sum(charge_usd) from treg_spend s where s.run_id = r.run_id), 0)::float8 as cost_usd
        from scrape_runs r order by coalesce(r.finished_at, r.started_at) desc nulls last limit 10`,
  ]);
  const t = latest[0];
  const today = days.length ? num(days[days.length - 1].fits) : 0;
  const bySource = new Map<string, SourceRow>();
  const get = (s: string) => {
    if (!bySource.has(s)) bySource.set(s, { source: s, found: 0, added: 0, verified: 0, ready: 0, applied: 0, responses: 0, cost_usd: null, unknown_charges: 0, cost_per_verified: null });
    return bySource.get(s)!;
  };
  for (const r of found) Object.assign(get(String(r.source)), { found: num(r.found), had_run: true });
  for (const r of sourceJobs) Object.assign(get(String(r.source)), { added: num(r.added), verified: num(r.verified), ready: num(r.ready), applied: num(r.applied), responses: num(r.responses) });
  for (const r of cost) Object.assign(get(String(r.source)), { cost_usd: r.usd === null ? null : num(r.usd), unknown_charges: num(r.unknown) });
  const sources = [...bySource.values()].map((s) => ({
    ...s, recorded: true,
    cost_per_verified: !s.unknown_charges && s.cost_usd !== null && s.verified > 0 ? s.cost_usd / s.verified : null,
  })).sort((a, b) => b.verified - a.verified || b.added - a.added || b.found - a.found);
  const o = outreach[0] ?? {};
  const st = spendTotals[0] ?? {};
  return {
    target: { min: t ? num(t.target_min) : 15, max: t ? num(t.target_max) : 25, today, days: days.map((d) => ({ day: String(d.day), fits: num(d.fits) })) },
    sources,
    outreach: { contacts: num(o.contacts), hiring_contacts: num(o.hiring_contacts), emails_found: num(o.emails_found), sent: num(o.sent), replied: num(o.replied), referred: num(o.referred), due: num(o.due) },
    spend: {
      today: num(st.today), month: num(st.month), unknown_month: num(st.unknown_month), calls_month: num(st.calls_month),
      by_account: byAccount.map((r) => ({ account: String(r.account), usd: num(r.usd), calls: num(r.calls) })),
      by_workstream: byWork.map((r) => ({ workstream: String(r.workstream), usd: num(r.usd), calls: num(r.calls) })),
    },
    runs: runs.map((r) => ({
      run_id: String(r.run_id), finished_at: r.finished_at ? new Date(r.finished_at as string).toISOString() : null,
      verified_fits: num(r.verified_fits), expanded: Boolean(r.expanded), cost_usd: num(r.cost_usd), errors: (r.errors as string[]) ?? [],
    })),
  };
}
