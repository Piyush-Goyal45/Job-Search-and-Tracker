import type { JobRow } from "./queries";

/** How good a job is for Vishal right now (higher = better). Used to order every queue.
 *  Match % carries most weight; priority, experience asked, freshness and ready-to-use help on top;
 *  stretch / verify / internship tags and stale postings push a job down. */
export function fitScore(j: Pick<JobRow, "match_pct" | "priority" | "experience" | "posted_at" | "title" | "applicants" | "easy_apply" | "resumes" | "referrals" | "salary_text">): number {
  let s = j.match_pct ?? 60;                                     // 0–100
  s += j.priority === 1 ? 18 : j.priority === 2 ? 9 : j.priority === 3 ? 0 : 6;
  const yrs = Number((j.experience ?? "").match(/\d+(\.\d+)?/)?.[0] ?? NaN);
  if (!Number.isNaN(yrs)) s += yrs <= 1 ? 8 : yrs <= 2 ? 5 : yrs <= 3 ? -4 : -12;
  if (j.posted_at) {
    const days = (Date.now() - Date.parse(j.posted_at)) / 864e5;
    s += days <= 2 ? 10 : days <= 7 ? 6 : days <= 14 ? 2 : days <= 30 ? -2 : -8;
  }
  if (j.applicants != null) s += j.applicants < 25 ? 4 : j.applicants < 100 ? 1 : -3;
  if (j.resumes?.some((r) => /^Tailored resume/i.test(r.label))) s += 3;
  if (j.referrals?.some((r) => r.status === "to_contact")) s += 3;
  if (j.easy_apply) s += 1;
  const t = j.title ?? "";
  if (/\[Stretch\]/i.test(t)) s -= 20;
  if (/\[Verify[^\]]*\]/i.test(t)) s -= 12;
  if (/\[(Internship|Part-time|Freelance)\]/i.test(t)) s -= 10;
  if (/month/i.test(j.salary_text ?? "") && /₹\s?\d{1,2},\d{3}/.test(j.salary_text ?? "")) s -= 6;   // tiny monthly pay
  return Math.round(s * 10) / 10;
}
export const byFit = <T extends Parameters<typeof fitScore>[0]>(a: T, b: T) => fitScore(b) - fitScore(a);

type ReadySortable = Parameters<typeof fitScore>[0] & Pick<JobRow, "id" | "updated_at" | "ready_fit_tier">;

/** 1 = posted in the last 90 days (or date unknown), 0 = older. Fresh jobs come first inside each fit tier. */
export const isFresh = (posted_at: string | null | undefined, now = Date.now()) =>
  !posted_at || Number.isNaN(Date.parse(posted_at)) || now - Date.parse(posted_at) <= 90 * 864e5 ? 1 : 0;

export const byReadyFit = (a: ReadySortable, b: ReadySortable) =>
  b.ready_fit_tier - a.ready_fit_tier ||
  isFresh(b.posted_at) - isFresh(a.posted_at) ||
  (b.match_pct ?? -1) - (a.match_pct ?? -1) ||
  byFit(a, b) ||
  b.updated_at.localeCompare(a.updated_at) ||
  a.id.localeCompare(b.id);
