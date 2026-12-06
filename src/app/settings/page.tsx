import { SettingsPage } from "@/components/Settings";
import { ToastProvider } from "@/components/ui";
export const dynamic = "force-dynamic";
export default function Page() { return <ToastProvider><SettingsPage slackThread={process.env.SLACK_THREAD_URL} /></ToastProvider>; }
