"use client";
import { useState, useSyncExternalStore } from "react";
import { Briefcase, Loader2, Lock } from "lucide-react";

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export default function LoginPage() {
  const interactive = useSyncExternalStore(subscribe, clientReady, serverReady);
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) }).catch(() => null);
    if (r?.ok) {
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } else {
      setErr((await r?.json().catch(() => ({})) ?? {}).error || "Sign-in failed"); setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4 bg-gradient-to-br from-indigo-50 via-white to-sky-50">
      <form method="post" action="/api/login" onSubmit={submit} className="w-full max-w-sm bg-white rounded-2xl shadow-xl shadow-indigo-100 ring-1 ring-slate-200 p-8 animate-fade-in">
        <div className="flex items-center gap-3 mb-6">
          <div className="size-10 rounded-xl bg-indigo-600 grid place-items-center text-white"><Briefcase className="size-5" /></div>
          <div>
            <h1 className="text-lg font-semibold">Company Records</h1>
            <p className="text-sm text-slate-500">Your job application tracker</p>
          </div>
        </div>
        <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="username">Username</label>
        <input id="username" name="username" autoComplete="username" value={username} onChange={(e) => setU(e.target.value)} required
          className="w-full rounded-lg border border-slate-300 px-3 py-2 mb-4 outline-none focus:ring-2 focus:ring-indigo-500" />
        <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setP(e.target.value)} required
          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500" />
        {err && <p role="alert" className="mt-3 text-sm text-rose-600">{err}</p>}
        <button type="submit" disabled={!interactive || busy}
          className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} Sign in
        </button>
      </form>
    </main>
  );
}
