"use client";

export type SyncResult = {
  scanned: number;
  inserted: number;
  matched: number;
  changed: number;
  filled: number;
  pending: number;
  lastSync: string;
};

export type SyncOutcome =
  | { ok: true; manual: boolean; result: SyncResult }
  | { ok: false; manual: boolean; status: number; error: string };

type Listener = (state: { syncing: boolean; lastOutcome: SyncOutcome | null }) => void;

const AUTO_COOLDOWN_MS = 15_000;

let inFlight: Promise<SyncOutcome> | null = null;
let didInitialSync = false;
let lastStartedAt = 0;
let lastOutcome: SyncOutcome | null = null;
const listeners = new Set<Listener>();

function emit() {
  const snap = { syncing: inFlight !== null, lastOutcome };
  listeners.forEach((fn) => fn(snap));
}

export function subscribeGmailSync(fn: Listener): () => void {
  listeners.add(fn);
  fn({ syncing: inFlight !== null, lastOutcome });
  return () => { listeners.delete(fn); };
}

export function isGmailSyncing(): boolean {
  return inFlight !== null;
}

/**
 * Starts POST /api/emails/sync and keeps the promise alive across Next.js client-side
 * navigations (and uses keepalive: true so even a hard navigation won't cancel it).
 */
export function triggerGmailSync(opts: { manual?: boolean; force?: boolean; reason?: "reload" | "inbox" | "manual" } = {}): Promise<SyncOutcome> | null {
  const manual = Boolean(opts.manual);
  const force = Boolean(opts.force || manual);
  if (inFlight) return inFlight;
  const now = Date.now();
  if (!force && lastStartedAt && now - lastStartedAt < AUTO_COOLDOWN_MS) return null;
  lastStartedAt = now;
  const p = (async (): Promise<SyncOutcome> => {
    try {
      const r = await fetch("/api/emails/sync", { method: "POST", keepalive: true });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        return { ok: false, manual, status: r.status, error: body.error || "Gmail did not respond." };
      }
      return { ok: true, manual, result: body as SyncResult };
    } catch {
      return { ok: false, manual, status: 0, error: "Gmail did not respond." };
    }
  })().then((outcome) => {
    inFlight = null;
    lastOutcome = outcome;
    emit();
    return outcome;
  });
  inFlight = p;
  emit();
  return p;
}

/** Fires once per full browser page load/reload (not on SPA route changes). */
export function triggerInitialReloadSync(): void {
  if (didInitialSync) return;
  didInitialSync = true;
  triggerGmailSync({ reason: "reload" });
}
