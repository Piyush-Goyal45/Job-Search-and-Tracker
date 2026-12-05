"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Briefcase, Download, KanbanSquare, LayoutDashboard, LogOut, Plus } from "lucide-react";
import { Button, cx } from "./ui";

export function Shell({ children, onAdd }: { children: React.ReactNode; onAdd: () => void }) {
  const path = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }
  const nav = [
    { href: "/", label: "Home", icon: LayoutDashboard },
    { href: "/board", label: "Board", icon: KanbanSquare },
  ];
  return (
    <div className="min-h-screen" data-hydrated={ready ? "1" : undefined}>
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-14 flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 mr-2 sm:mr-4">
            <span className="size-8 rounded-lg bg-indigo-600 grid place-items-center text-white"><Briefcase className="size-4" /></span>
            <span className="font-semibold hidden sm:inline">Company Records</span>
          </Link>
          <nav className="flex items-center gap-1">
            {nav.map((n) => (
              <Link key={n.href} href={n.href}
                className={cx("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium",
                  path === n.href ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100")}>
                <n.icon className="size-4" />{n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href="/api/export" className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100" title="Download everything (CSV + resume PDFs)">
              <Download className="size-4" />Export
            </a>
            <Button variant="primary" onClick={onAdd} data-testid="add-job-btn"><Plus className="size-4" /><span className="hidden sm:inline">Add job</span></Button>
            <button onClick={logout} aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><LogOut className="size-4" /></button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
