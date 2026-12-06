import { Suspense } from "react";
import { InboxPage } from "@/components/Inbox";
import { ToastProvider } from "@/components/ui";
import { listJobs } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <ToastProvider><Suspense><InboxPage initial={await listJobs()} slackThread={process.env.SLACK_THREAD_URL} gmailAccount={process.env.GMAIL_ADDRESS} /></Suspense></ToastProvider>;
}
