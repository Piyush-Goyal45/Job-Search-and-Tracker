import { SourcesPage } from "@/components/Sources";
import { ToastProvider } from "@/components/ui";
import { getInsights } from "@/lib/insights";
import { getScraper } from "@/lib/settings";
import { coverageFor } from "@/lib/source-coverage";

export const dynamic = "force-dynamic";

export default async function Page() {
  const data = await getInsights();
  const coverage = coverageFor(await getScraper());   // sequential: parallel queries through the pooler can stall
  return <ToastProvider><SourcesPage data={data} coverage={coverage} slackThread={process.env.SLACK_THREAD_URL} /></ToastProvider>;
}
