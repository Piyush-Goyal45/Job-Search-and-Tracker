import { Board } from "@/components/Board";
import { ToastProvider } from "@/components/ui";
import { listJobs } from "@/lib/queries";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Page() {
  const jobs = await listJobs();
  const [u] = await sql`select count(*)::int as n from emails e where e.job_id is null and e.category = 'action' and e.done_at is null`;
  return <ToastProvider><Board initial={jobs} unmatched={u.n} slackThread={process.env.SLACK_THREAD_URL} /></ToastProvider>;
}
