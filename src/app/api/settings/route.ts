import { NextResponse } from "next/server";
import { z } from "zod";
import { applicationProfileSchema } from "@/lib/application-profile";
import { DOT_MODELS, isDot, EMPTY_PROFILE, PROVIDERS, PROVIDER_LABEL, REASONING, allSettings, listExtensionTokens, getAI, getProfile, keyStatus, saveAI, saveProfile } from "@/lib/settings";
export const dynamic = "force-dynamic";

export async function GET() {
  const all = await allSettings();
  const [profile, ai, keys, tokens] = await Promise.all([getProfile(all), getAI(all), keyStatus(all), listExtensionTokens(all)]);
  return NextResponse.json({ profile, ai, keys, tokens, providers: PROVIDERS.map((p) => ({ id: p, label: PROVIDER_LABEL[p] })), reasoning: REASONING });
}
const ProfileS = z.object(Object.fromEntries(Object.entries(EMPTY_PROFILE)
  .filter(([, v]) => typeof v === "string" || typeof v === "boolean")
  .map(([k, v]) => [k, typeof v === "boolean" ? z.boolean() : z.string().max(k === "resume_facts" ? 40000 : 2000)])))
  .extend(applicationProfileSchema.shape).partial();
const AIS = z.object({ provider: z.enum(PROVIDERS), model: z.string().min(1).max(120), reasoning: z.enum(REASONING) }).refine((a) => !isDot(a.provider) || DOT_MODELS[a.provider].includes(a.model));
export async function PUT(req: Request) {
  const body = await req.json().catch(() => ({}));
  const p = z.object({ profile: ProfileS.optional(), ai: AIS.optional() }).safeParse(body);
  if (!p.success) return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
  if (p.data.profile) await saveProfile(p.data.profile as never);
  if (p.data.ai) await saveAI(p.data.ai);
  return NextResponse.json({ ok: true });
}
