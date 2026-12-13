import { SourcesPage } from "@/components/Sources";
import { ToastProvider } from "@/components/ui";
import { getInsights } from "@/lib/insights";

export const dynamic = "force-dynamic";

export default async function Page() {
  const data = await getInsights();
  return <ToastProvider><SourcesPage data={data} slackThread={process.env.SLACK_THREAD_URL} /></ToastProvider>;
}
