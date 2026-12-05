import { Board } from "@/components/Board";
import { ToastProvider } from "@/components/ui";
import { listJobs } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <ToastProvider><Board initial={await listJobs()} /></ToastProvider>;
}
