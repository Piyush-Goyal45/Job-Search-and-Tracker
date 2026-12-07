// One small client for the four providers. Server-only: keys come from settings.providerKey().
import { DOT_MODEL, providerKey, type ApiProvider, type Provider, type Reasoning } from "./settings";

const T = 45_000;
async function call(url: string, init: RequestInit, signal = AbortSignal.timeout(T)) {
  const r = await fetch(url, { ...init, signal });
  const text = await r.text();
  let body: unknown; try { body = JSON.parse(text); } catch { body = text; }
  return { ok: r.ok, status: r.status, body: body as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
function fail(p: string, r: { status: number; body: unknown }): never {
  const b = r.body as { error?: { message?: string } | string } | string;
  const msg = typeof b === "string" ? b.slice(0, 160) : typeof b?.error === "string" ? b.error : b?.error?.message ?? "";
  throw new Error(`${p} returned HTTP ${r.status}${msg ? `: ${String(msg).slice(0, 160)}` : ""}`);
}
async function need(p: ApiProvider) {
  const k = await providerKey(p);
  if (!k) throw new Error(`No API key saved for ${p}. Add it in Settings.`);
  return k;
}

export async function listModels(p: Provider): Promise<string[]> {
  if (p === "dot-antigravity") return [DOT_MODEL];
  const k = await need(p);
  if (p === "gemini") {
    const r = await call("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": k } });
    if (!r.ok) fail("Gemini", r);
    return (r.body.models ?? []).filter((m: { supportedGenerationMethods?: string[]; name: string }) => m.supportedGenerationMethods?.includes("generateContent") && !/tts|image|embedding|aqa|live|audio/.test(m.name))
      .map((m: { name: string }) => m.name.replace(/^models\//, ""));
  }
  if (p === "anthropic") {
    const r = await call("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": k, "anthropic-version": "2023-06-01" } });
    if (!r.ok) fail("Anthropic", r);
    return (r.body.data ?? []).map((m: { id: string }) => m.id);
  }
  const base = p === "openai" ? "https://api.openai.com/v1" : "https://opencode.ai/zen/v1";
  const r = await call(`${base}/models`, { headers: { Authorization: `Bearer ${k}` } });
  if (!r.ok) fail(p === "openai" ? "OpenAI" : "OpenCode", r);
  const ids: string[] = (r.body.data ?? []).map((m: { id: string }) => m.id);
  return p === "openai" ? ids.filter((i) => /^(gpt|o\d|chatgpt)/.test(i) && !/audio|realtime|transcribe|tts|image|search/.test(i)).sort() : ids.sort();
}

const BUDGET: Record<Reasoning, number> = { off: 0, low: 1024, medium: 4096, high: 12000 };

/** Returns the model's text. `system` holds the rules and facts; `user` holds the task. */
export async function complete(p: ApiProvider, model: string, reasoning: Reasoning, system: string, user: string, maxTokens = 2000, signal?: AbortSignal): Promise<string> {
  const k = await need(p);
  if (p === "gemini") {
    const thinking = /gemini-3/.test(model)
      ? (reasoning === "off" || reasoning === "low" ? { thinkingLevel: "low" } : { thinkingLevel: "high" })
      : { thinkingBudget: reasoning === "off" && /pro/.test(model) ? 128 : BUDGET[reasoning] };
    const body = (withThinking: boolean) => JSON.stringify({
      systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { maxOutputTokens: maxTokens + (withThinking ? BUDGET[reasoning] : 0), temperature: 0.6, responseMimeType: "application/json", ...(withThinking ? { thinkingConfig: thinking } : {}) },
    });
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    let r = await call(url, { method: "POST", headers: { "x-goog-api-key": k, "Content-Type": "application/json" }, body: body(true) }, signal);
    if (!r.ok && r.status === 400) r = await call(url, { method: "POST", headers: { "x-goog-api-key": k, "Content-Type": "application/json" }, body: body(false) }, signal);
    if (!r.ok) fail("Gemini", r);
    return (r.body.candidates?.[0]?.content?.parts ?? []).filter((x: { thought?: boolean }) => !x.thought).map((x: { text?: string }) => x.text ?? "").join("");
  }
  if (p === "anthropic") {
    const think = reasoning !== "off" ? { thinking: { type: "enabled", budget_tokens: Math.max(1024, BUDGET[reasoning]) } } : {};
    const r = await call("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "x-api-key": k, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: JSON.stringify({ model, max_tokens: maxTokens + (reasoning !== "off" ? Math.max(1024, BUDGET[reasoning]) : 0), system, messages: [{ role: "user", content: user }], ...think }),
    }, signal);
    if (!r.ok) fail("Anthropic", r);
    return (r.body.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("");
  }
  if (p === "openai") {
    const req = (withReasoning: boolean) => call("https://api.openai.com/v1/responses", {
      method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, instructions: system, input: user, max_output_tokens: maxTokens + (withReasoning ? BUDGET[reasoning] : 0),
        ...(withReasoning && reasoning !== "off" ? { reasoning: { effort: reasoning } } : {}) }),
    }, signal);
    let r = await req(true);
    if (!r.ok && r.status === 400) r = await req(false);
    if (!r.ok) fail("OpenAI", r);
    return (r.body.output ?? []).flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? []).filter((c: { type: string }) => c.type === "output_text").map((c: { text?: string }) => c.text ?? "").join("");
  }
  const req = (withReasoning: boolean) => call("https://opencode.ai/zen/v1/chat/completions", {
    method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }],
      ...(withReasoning && reasoning !== "off" ? { reasoning_effort: reasoning } : {}) }),
  }, signal);
  let r = await req(true);
  if (!r.ok && r.status === 400) r = await req(false);
  if (!r.ok) fail("OpenCode", r);
  return r.body.choices?.[0]?.message?.content ?? "";
}
