"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Briefcase, CircleHelp, Download, Inbox, MessageCircle, KanbanSquare, LayoutDashboard, LogOut, Plus, Settings } from "lucide-react";
import { STAGES } from "@/lib/stages";
import { triggerGmailSync, triggerInitialReloadSync } from "@/lib/gmail-sync-client";
import { Modal } from "./Modal";
import { PageSwitcher } from "./PageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { Button, cx } from "./ui";

export function Shell({ children, onAdd, slackThread, fullHeight = false }: { children: React.ReactNode; onAdd: () => void; slackThread?: string; fullHeight?: boolean }) {
  const [guide, setGuide] = useState(false);
  const descriptions: Record<string, string> = {
    saved: "Keep for later or review fit. This is outside the apply queue.",
    verify: "A promising lead with one named check left — for example confirming it’s still open, the experience asked, the tech stack, or the role behind a hiring post.",
    tailoring: "A role-specific resume is being prepared or reviewed.",
    ready: "Verified open and a fit for your stack and experience, with the resume ready. Apply, mark it Applied, then email the hiring contact.",
    blocked: "You tried to apply but couldn’t submit. Add a reason and a retry date if useful.",
    applied: "You submitted an application and are waiting for a response.",
    screening: "An assessment, recruiter screen, or initial review is in progress.",
    interview: "An interview is scheduled or in progress.",
    offer: "The employer made an offer.",
    rejected: "The employer declined or closed your application.",
    ghosted: "You closed the application after getting no reply.",
  };
  const path = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    triggerInitialReloadSync();
  }, []);
  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }
  const nav = [
    { href: "/", label: "Home", icon: LayoutDashboard },
    { href: "/board", label: "Board", icon: KanbanSquare },
    { href: "/inbox", label: "Inbox", icon: Inbox },
    { href: "/sources", label: "Sources", icon: BarChart3 },
    { href: "/settings", label: "Settings", icon: Settings },
  ];
  return (
    <div className={fullHeight ? "flex h-dvh flex-col overflow-hidden" : "min-h-screen"} data-hydrated={ready ? "1" : undefined}>
      <header className="sticky top-0 z-30 shrink-0 bg-white/85 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-[1440px] px-3 sm:px-6 h-14 flex items-center gap-1.5 sm:gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2 sm:mr-4">
            <span className="size-8 rounded-lg bg-indigo-600 grid place-items-center text-white"><Briefcase className="size-4" /></span>
            <span className="font-semibold hidden sm:inline">Company Records</span>
          </Link>
          <nav className="flex min-w-0 items-center gap-0.5 sm:gap-1">
            {nav.map((n) => (
              <Link key={n.href} href={n.href}
                onClick={n.href === "/inbox" ? () => { triggerGmailSync({ reason: "inbox", force: true }); } : undefined}
                aria-label={n.label} title={n.label}
                className={cx("inline-flex items-center gap-1.5 rounded-lg px-2 sm:px-3 py-1.5 text-sm font-medium",
                  path === n.href ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100")}>
                <n.icon className="size-4" /><span className="hidden lg:inline">{n.label}</span>
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-2">
            <PageSwitcher pages={nav} />
            <ThemeToggle />
            <button type="button" onClick={() => setGuide(true)} aria-label="Stage guide" title="Stage guide" className="hidden sm:inline-flex items-center gap-1 rounded-lg p-2 text-slate-600 hover:bg-slate-100"><CircleHelp className="size-4" /><span className="hidden lg:inline text-sm">Stages</span></button>
            {slackThread && <a href={slackThread} target="_blank" rel="noreferrer" aria-label="Ask dot in Slack" title="Ask dot in Slack" className="hidden sm:inline-flex items-center gap-1 rounded-lg p-2 text-slate-600 hover:bg-slate-100"><MessageCircle className="size-4" /><span className="hidden lg:inline text-sm">Ask dot</span></a>}
            <a href="/api/export" className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100" title="Download everything (CSV + resume PDFs)">
              <Download className="size-4" />Export
            </a>
            <Button variant="primary" onClick={onAdd} data-testid="add-job-btn"><Plus className="size-4" /><span className="hidden sm:inline">Add job</span></Button>
            <button onClick={logout} aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><LogOut className="size-4" /></button>
          </div>
        </div>
      </header>
      {guide && <Modal title="Stage guide" onClose={() => setGuide(false)}><dl className="space-y-2">
        {STAGES.map((s) => <div key={s.key} className="grid gap-1 rounded-lg bg-slate-50 px-3 py-2 sm:grid-cols-[9rem_1fr]"><dt className="font-semibold text-sm">{s.label}</dt><dd className="text-sm text-slate-600">{descriptions[s.key]}</dd></div>)}
      </dl></Modal>}
      <main className={fullHeight ? "mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col overflow-hidden px-3 sm:px-6 pt-3 pb-2" : "mx-auto max-w-[1440px] px-4 sm:px-6 py-4 sm:py-6"}>{children}</main>
    </div>
  );
}
