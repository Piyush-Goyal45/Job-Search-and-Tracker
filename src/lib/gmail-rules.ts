// Keep filters aligned with the legacy Gmail worker. No mailbox writes.
import { normCompany } from "./stages";
export const PROMO = /% off|savings|sale\b|discount|webinar|welcome session|survey|rate the support|how would you rate|newsletter|verification|verify your|password|receipt|invoice|subscription|issue #\d/i;
const ALERT_FROM = /jobalerts-noreply@linkedin|jobs-listings@linkedin|news@|newsletter|digest|noreply@glassdoor|alert|recommendation|marketing|promo/i;
const ALERT_SUBJECT = /job alert|jobs? (for|matching) you|new jobs|recommended jobs|jobs you may be interested|is hiring|are hiring|top job picks|people viewed|weekly|webinar|newsletter/i;
const AUTO = /no-?reply|do-?not-?reply|news|newsletter|hello@|team@|info@|updates?@|marketing|notifications?@|support@|community|events@|digest/i;
const JOB_SUBJECT = /application|applied|applying|candidate|candidature|position|\brole\b|opening|interview|assessment|offer|shortlist|hiring process|next steps|recruit|your (profile|resume|cv)/i;
const RULES = [
  ["offer", /offer letter|pleased to (extend|offer)|offer of employment|we('re| are) excited to offer/i],
  ["rejection", /unfortunately|regret to inform|not (be )?moving forward|decided not to (move forward|proceed)|not been selected|will not be progressing|position has been filled|other candidates whose/i],
  ["interview", /\binterview\b|schedule (a|your) (call|chat|meeting)|your availability|calendar invite|technical round|hr round/i],
  ["assessment", /assessment|coding (test|challenge|round)|hackerrank|hackerearth|codility|codesignal|mettl|online test|take-home|assignment/i],
  ["applied_ack", /application (was |has been )?(sent|received|submitted)|application to .{1,80}? (successfully )?(sent|received|submitted)|successfully submitted|thank(s| you) for (applying|your application|your interest)|we (have )?received your application|your application to|successfully applied/i],
] as const;
// In the body, an interview needs an explicit invitation; marketing footers ("interview tips") and receipts must not count.
const BODY_INTERVIEW = /(invite|invitation|invited|like) (you )?(to|for) (an? |the |your )?(\w+ )?interview|interview (is )?(scheduled|invitation|invite)|schedule (a|your|an) (call|chat|meeting|interview)|share your availability|calendar invite|technical round|hr round/i;

export function classify(subject: string, body: string) {
  // The subject states what the email is. Only fall back to the body when the subject is neutral,
  // and never let the body upgrade an application receipt to an interview (6 Dec: Wellfound receipt -> Interview).
  const bySubject = RULES.find(([, rx]) => rx.test(subject))?.[0];
  if (bySubject) return bySubject;
  const b = body.slice(0, 3000);
  for (const [kind, rx] of RULES) {
    if (kind === "interview" ? BODY_INTERVIEW.test(b) : rx.test(b)) return kind;
  }
  return "other";
}
export const ORDER = ["saved","tailoring","ready","blocked","applied","screening","interview","offer","rejected","ghosted"];
const TARGET: Record<string,string> = { applied_ack: "applied", assessment: "screening", interview: "interview", rejection: "rejected", offer: "offer" };
type Follow = { id: string; companyId: string; title: string; externalId?: string };
type Company = { id: string; name: string };

export function identify(sender: string, subject: string, body: string, companies: Company[], jobs: Follow[], html = "") {
  if (ALERT_FROM.test(sender) || ALERT_SUBJECT.test(subject) || PROMO.test(subject)) return null;
  const kind = classify(subject, body);
  const hay = " "+normCompany(subject+" "+body.slice(0,4000))+" ";
  const domain = sender.split("@").at(-1)?.toLowerCase().replace(/[-.]/g,"") ?? "";
  const candidates = companies.map((c) => {
    const n = normCompany(c.name), key=n.replaceAll(" ","");
    return { id:c.id, weight:n.length < 3 ? 0 : key.length >= 4 && domain.includes(key) ? 100+key.length : hay.includes(" "+n+" ") ? n.length : 0 };
  }).filter((x) => x.weight).sort((a,b) => b.weight-a.weight);
  const c = candidates[0] && candidates[0].weight !== candidates[1]?.weight ? candidates[0] : undefined;
  if (!JOB_SUBJECT.test(subject) || (kind === "other" && (!c || !sender || AUTO.test(sender)))) return null;
  const possible = jobs.filter((j) => j.companyId === c?.id);
  const byId = jobs.filter((j) => j.externalId && /^\d{5,}$/.test(j.externalId) &&
    new RegExp(`(?:jobs/view/(?:[a-z0-9-]*-)?|[?&](?:jobId|currentJobId)=)${j.externalId}(?!\\d)`,"i").test(subject+" "+body+" "+html));
  const byTitle = possible.filter((j) => { const t = normCompany(j.title); return t.length >= 8 && hay.includes(" "+t+" "); });
  const exact = byId.length === 1 ? byId[0] : byTitle.length === 1 ? byTitle[0] : undefined;
  return { kind, jobId: (exact ?? (possible.length === 1 ? possible[0] : undefined))?.id ?? null, exact: Boolean(exact) };
}

export function mailStage(current: string, kind: string) {
  const next = TARGET[kind];
  if (!next || current === "offer") return;
  if (next === "rejected" || next === "offer") return next === current ? undefined : next;
  if (current === "rejected") return;
  if (ORDER.indexOf(next) > ORDER.indexOf(current === "ghosted" ? "applied" : current)) return next;
}
