import { Home } from "@/components/Home";
import { ToastProvider } from "@/components/ui";
import { sql } from "@/lib/db";
import { listJobs } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [jobs, [u]] = await Promise.all([listJobs(), sql`select count(*)::int as n from emails where job_id is null and needs_review`]);
  return <ToastProvider><Home initial={jobs} unmatched={u.n} slackThread={process.env.SLACK_THREAD_URL} /></ToastProvider>;
}
