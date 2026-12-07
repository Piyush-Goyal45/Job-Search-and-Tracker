// Apply Assistant settings: profile, AI choice, provider keys (AES-GCM encrypted), extension token (hashed).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { EMPTY_APPLICATION_PROFILE, type ApplicationProfile } from "./application-profile";

export const API_PROVIDERS = ["gemini", "anthropic", "openai", "opencode"] as const;
export const PROVIDERS = [...API_PROVIDERS, "dot-antigravity"] as const;
export type ApiProvider = (typeof API_PROVIDERS)[number];
export const DOT_MODEL = "default";
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_LABEL: Record<Provider, string> = { gemini: "Google Gemini", anthropic: "Anthropic Claude", openai: "OpenAI", opencode: "OpenCode Zen", "dot-antigravity": "dot computer · Antigravity" };
export const ENV_KEY: Record<ApiProvider, string> = { gemini: "GEMINI_API_KEY", anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", opencode: "OPENCODE_API_KEY" };
export const REASONING = ["off", "low", "medium", "high"] as const;
export type Reasoning = (typeof REASONING)[number];

export type Profile = ApplicationProfile & {
  full_name: string; email: string; phone: string; city: string; linkedin: string; github: string; portfolio: string;
  college: string; degree: string; graduation_year: string; cgpa: string;
  current_company: string; current_title: string; current_title_since: string; total_experience: string;
  notice_period: string; earliest_joining: string; current_ctc: string; expected_ctc: string; expected_ctc_only_when_asked: boolean;
  relocation: string; work_authorization: string; needs_sponsorship: string; gender: string; disability: string;
  why_change: string; extra_notes: string; resume_facts: string;
};
export const EMPTY_PROFILE: Profile = {
  ...EMPTY_APPLICATION_PROFILE,
  full_name: "", email: "", phone: "", city: "", linkedin: "", github: "", portfolio: "",
  college: "", degree: "", graduation_year: "", cgpa: "",
  current_company: "", current_title: "", current_title_since: "", total_experience: "",
  notice_period: "", earliest_joining: "", current_ctc: "", expected_ctc: "", expected_ctc_only_when_asked: true,
  relocation: "", work_authorization: "", needs_sponsorship: "", gender: "", disability: "",
  why_change: "", extra_notes: "", resume_facts: "",
};
export type AIChoice = { provider: Provider; model: string; reasoning: Reasoning };
export const DEFAULT_AI = { provider: "gemini", model: "gemini-3-flash-preview", reasoning: "low" } satisfies AIChoice;

// One query for all settings. Parallel queries through the Supabase pooler can stall (pipelining), so callers read once.
export async function allSettings(): Promise<Record<string, unknown>> {
  const rows = await sql`select key, value from app_settings`;
  return Object.fromEntries(rows.map((r) => [String(r.key), r.value]));
}
async function getSetting<T>(key: string, all?: Record<string, unknown>): Promise<T | undefined> {
  return ((all ?? (await allSettings()))[key] as T | undefined);
}
async function setSetting(key: string, value: unknown) {
  await sql`insert into app_settings(key, value) values (${key}, ${sql.json(value as never)})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

export async function getProfile(all?: Record<string, unknown>): Promise<Profile> { return { ...EMPTY_PROFILE, ...((await getSetting<Partial<Profile>>("profile", all)) ?? {}) }; }
export async function saveProfile(p: Partial<Profile>) {
  const clean = Object.fromEntries(Object.entries(p).filter(([k]) => k in EMPTY_PROFILE));
  await setSetting("profile", { ...(await getProfile()), ...clean });
}
export async function getAI(all?: Record<string, unknown>): Promise<AIChoice> { return { ...DEFAULT_AI, ...((await getSetting<Partial<AIChoice>>("ai", all)) ?? {}) }; }
export async function saveAI(a: AIChoice) { await setSetting("ai", a); }

// ---- provider keys: never sent to the browser; stored encrypted with a key derived from SESSION_SECRET ----
import { decrypt, encrypt } from "./crypto-box";
export { decrypt, encrypt };
type KeyStore = Partial<Record<ApiProvider, { enc: string; last4: string; saved_at: string }>>;
export async function saveKey(p: ApiProvider, key: string | null) {
  const store = (await getSetting<KeyStore>("ai_keys")) ?? {};
  if (key) store[p] = { enc: encrypt(key.trim()), last4: key.trim().slice(-4), saved_at: new Date().toISOString() };
  else delete store[p];
  await setSetting("ai_keys", store);
}
export async function providerKey(p: ApiProvider): Promise<string | null> {
  const s = (await getSetting<KeyStore>("ai_keys"))?.[p];
  if (s) { try { return decrypt(s.enc); } catch { return null; } }
  return process.env[ENV_KEY[p]]?.trim() || null;
}
export async function keyStatus(all?: Record<string, unknown>): Promise<Record<ApiProvider, { set: boolean; last4: string | null; from: "dashboard" | "server" | null }>> {
  const store = (await getSetting<KeyStore>("ai_keys", all)) ?? {};
  return Object.fromEntries(API_PROVIDERS.map((p) => {
    const s = store[p]; const env = process.env[ENV_KEY[p]]?.trim();
    return [p, s ? { set: true, last4: s.last4, from: "dashboard" } : env ? { set: true, last4: env.slice(-4), from: "server" } : { set: false, last4: null, from: null }];
  })) as never;
}

// ---- extension token: shown once, stored as a SHA-256 hash ----
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
export async function newExtensionToken() {
  const token = "cr_" + randomBytes(24).toString("base64url");
  await setSetting("extension_token", { hash: hash(token), last4: token.slice(-4), created_at: new Date().toISOString() });
  return token;
}
export async function extensionTokenInfo(all?: Record<string, unknown>) {
  const t = await getSetting<{ last4: string; created_at: string }>("extension_token", all);
  return t ? { last4: t.last4, created_at: t.created_at } : null;
}
export async function checkExtensionToken(header: string | null) {
  const token = header?.replace(/^Bearer\s+/i, "").trim();
  if (!token || !token.startsWith("cr_")) return false;
  // Two independent tokens: Vishal's own extension, and dot's browser (so neither replaces the other).
  const all = await allSettings();
  for (const key of ["extension_token", "dot_extension_token"]) {
    const t = await getSetting<{ hash: string }>(key, all);
    if (!t) continue;
    const a = Buffer.from(hash(token)), b = Buffer.from(t.hash);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}
