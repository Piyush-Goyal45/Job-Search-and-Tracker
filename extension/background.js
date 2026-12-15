/* dot Apply Assistant: service worker. Talks to Company Records with your extension token; the page never sees the token. */
const cfg = async () => { const c = await chrome.storage.local.get(["baseUrl", "token"]); return { baseUrl: (c.baseUrl || "").replace(/\/+$/, ""), token: c.token || "" }; };
async function api(path, init = {}) {
  const { baseUrl, token } = await cfg();
  if (!/^https?:\/\//.test(baseUrl)) throw new Error("Add your dashboard URL in the dot Apply Assistant options.");
  if (!token) throw new Error("Add your extension token in the dot Apply Assistant options.");
  const r = await fetch(baseUrl + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) }, signal: AbortSignal.timeout(init.timeout || 70000) });
  if (r.status === 401) throw new Error("The dashboard rejected the token. Make a new one in Settings and paste it in the options.");
  return r;
}
async function json(path, init) { const r = await api(path, init); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Dashboard error ${r.status}`); return j; }

// per-tab session: { active, jobId, matches, confident, host }
const key = (tabId) => `s:${tabId}`;
async function getS(tabId) { return (await chrome.storage.session.get(key(tabId)))[key(tabId)] || {}; }
async function setS(tabId, patch) { const s = { ...(await getS(tabId)), ...patch }; await chrome.storage.session.set({ [key(tabId)]: s }); return s; }
let profileCache = { at: 0, profile: null };
async function profile(fresh = false) { if (!fresh && Date.now() - profileCache.at < 120000 && profileCache.profile) return profileCache.profile; const j = await json("/api/autofill/profile"); profileCache = { at: Date.now(), profile: j.profile }; return j.profile; }
// LinkedIn and Indeed show many jobs in one tab: the site's job id says which job you are on.
const jobKey = (u) => { try { const x = new URL(u);
  if (/(^|\.)linkedin\.com$/.test(x.hostname)) { const id = x.pathname.match(/\/jobs\/view\/(?:[^/]*?-)?(\d{6,})(?:\/|$)/)?.[1] || x.searchParams.get("currentJobId"); return id ? `li:${id}` : ""; }
  if (/(^|\.)indeed\.com$/.test(x.hostname)) { const id = x.searchParams.get("jk") || x.searchParams.get("vjk"); return id ? `in:${id}` : ""; }
} catch { /* not a URL */ } return ""; };
async function match(tabId, url, title) {
  const m = await json(`/api/autofill/match?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title || "")}`);
  return setS(tabId, { matches: m.matches, confident: m.confident, jobId: m.confident ? m.matches[0].id : null, linked: null, jobKey: jobKey(url) });
}
const site = (u) => { try { return new URL(u).hostname.split(".").slice(-2).join("."); } catch { return ""; } };

async function start(tab) {
  const { token } = await cfg();
  if (!token) { chrome.runtime.openOptionsPage(); return; }
  if (!/^https?:/.test(tab.url || "")) return;
  let s = await getS(tab.id);
  const k = jobKey(tab.url);
  // Same tab, different LinkedIn/Indeed job: forget the previous job and look this one up.
  if (k && s.jobKey !== k) s = await setS(tab.id, { jobId: null, matches: [], confident: false, linked: null, jobKey: k });
  if (!s.jobId) {
    try { s = await match(tab.id, tab.url, tab.title); } catch { /* panel shows the error from session */ }
  }
  // "Apply on company website" from Naukri, LinkedIn, Indeed…: the employer's page opens in a new tab. Link it to the job
  // you had open in the tab that opened it, or else to the job you saved in the last 45 minutes. You can change it in the panel.
  // A LinkedIn/Indeed job page is the job itself: never borrow the job from another tab or a recent save.
  if (!s.jobId && !k) {
    const opener = tab.openerTabId ? await getS(tab.openerTabId) : {};
    const { lastSaved } = await chrome.storage.session.get("lastSaved");
    const pick = opener.jobId ? { ...(opener.matches || []).find((x) => x.id === opener.jobId), id: opener.jobId, via: "opener" }
      : lastSaved && Date.now() - lastSaved.at < 45 * 60_000 ? { ...lastSaved.job, via: "recent" } : null;
    if (pick?.id) s = await setS(tab.id, { jobId: pick.id, confident: false, linked: pick.via, matches: [pick, ...(s.matches || []).filter((x) => x.id !== pick.id)] });
  }
  await setS(tab.id, { active: false, host: site(tab.url) });
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["core.js", "content.js"] }).catch(() => {});
  // Only opens the panel. Nothing is filled until you press Start in it.
  await chrome.tabs.sendMessage(tab.id, { cmd: "open" }).catch(() => {});
}
chrome.action.onClicked.addListener(start);
chrome.commands.onCommand.addListener(async (c) => { if (c === "start-fill") { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); if (tab) start(tab); } });
// dot does not follow you to the next page by itself. Open the panel and press Start (or Fill new fields) when you want it to fill again.
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(key(tabId)));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab?.id;
  (async () => {
    try {
      switch (msg.cmd) {
        case "session": { const s = await getS(tabId); return reply({ ok: true, profile: await profile(msg.fresh === true), jobId: s.jobId || null, matches: s.matches || [], confident: Boolean(s.confident), linked: s.linked || null }); }
        case "saveJob": {
          const r = await json("/api/autofill/jobs", { method: "POST", body: JSON.stringify(msg.job) });
          const s = await getS(tabId);
          await setS(tabId, { jobId: r.job.id, confident: true, linked: null, matches: [r.job, ...(s.matches || []).filter((x) => x.id !== r.job.id)] });
          await chrome.storage.session.set({ lastSaved: { job: r.job, at: Date.now() } });
          await chrome.tabs.sendMessage(tabId, { cmd: "job", jobId: r.job.id }).catch(() => {});
          return reply({ ok: true, ...r });
        }
        case "rememberAll": await chrome.tabs.sendMessage(tabId, { cmd: "remember", jobId: msg.jobId, url: msg.url }).catch(() => {}); return reply({ ok: true });
        case "recall": return reply({ ok: true, ...(await json("/api/autofill/recall", { method: "POST", body: JSON.stringify({ questions: msg.questions }) })) });
        case "remember": return reply({ ok: true, ...(await json("/api/autofill/remember", { method: "POST", body: JSON.stringify({ job_id: msg.jobId || null, page_url: msg.url || null, answers: msg.answers }) })) });
        case "rematch": { if (!tabId) return reply({ ok: false }); await setS(tabId, { jobId: null, matches: [], confident: false, linked: null }); const s = await match(tabId, msg.url, sender.tab?.title).catch(() => getS(tabId)); return reply({ ok: true, jobId: s.jobId || null }); }
        case "setJob": { await setS(tabId, { jobId: msg.jobId, confident: false }); await chrome.tabs.sendMessage(tabId, { cmd: "job", jobId: msg.jobId }); return reply({ ok: true }); }
        case "search": { const m = await json(`/api/autofill/match?q=${encodeURIComponent(msg.q)}`); const s = await getS(tabId); const keep = (s.matches || []).filter((x) => x.id === s.jobId); await setS(tabId, { matches: [...keep, ...m.matches.filter((x) => x.id !== s.jobId)] }); return reply({ ok: true, matches: [...keep, ...m.matches.filter((x) => x.id !== s.jobId)] }); }
        case "answers": { const j = await json("/api/autofill/answers", { method: "POST", body: JSON.stringify({ job_id: msg.jobId || null, page_url: msg.url, manual: msg.manual === true, questions: msg.questions }) }); return reply(j); }
        case "resume": {
          const r = await api(`/api/autofill/resume${msg.jobId ? `?job_id=${msg.jobId}` : ""}`);
          if (!r.ok) return reply({ ok: false });
          const buf = new Uint8Array(await r.arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          return reply({ ok: true, base64: btoa(bin), filename: decodeURIComponent(r.headers.get("X-Filename") || "resume.pdf"), label: decodeURIComponent(r.headers.get("X-Resume-Label") || ""), source: r.headers.get("X-Resume-Source") });
        }
        case "report": await chrome.tabs.sendMessage(tabId, { cmd: "rows", frameId: sender.frameId, rows: msg.rows }, { frameId: 0 }).catch(() => {}); return reply({ ok: true });
        case "broadcast":
          await setS(tabId, { active: msg.payload.cmd !== "stop" });
          await chrome.tabs.sendMessage(tabId, msg.payload).catch(() => {}); return reply({ ok: true });
        case "toFrame": await chrome.tabs.sendMessage(tabId, msg.payload, { frameId: msg.frameId }).catch(() => {}); return reply({ ok: true });
        case "capture": {
          const res = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => (globalThis.DotCore ? globalThis.DotCore.capture(globalThis.DotCore.scan()) : []) });
          const fields = res.flatMap((r) => r.result || []).slice(0, 400);
          const s = await getS(tabId);
          await json("/api/autofill/capture", { method: "POST", body: JSON.stringify({ page_url: sender.tab.url, job_id: s.jobId || null, fields }) });
          return reply({ ok: true, count: fields.length });
        }
        case "applied": {
          const j = await json("/api/autofill/applied", { method: "POST", body: JSON.stringify({ job_id: msg.jobId, page_url: msg.url }) });
          const s = await getS(tabId);
          await setS(tabId, { matches: (s.matches || []).map((m) => m.id === msg.jobId ? { ...m, stage: j.stage, applied_at: j.applied_at ?? m.applied_at ?? null } : m) });
          return reply({ ok: true, ...j });
        }
        case "ping": return reply({ ok: true, ...(await json("/api/autofill/profile").then(() => ({ connected: true }))) });
        default: return reply({ ok: false, error: "unknown command" });
      }
    } catch (e) { reply({ ok: false, error: e.message || String(e) }); }
  })();
  return true;
});
