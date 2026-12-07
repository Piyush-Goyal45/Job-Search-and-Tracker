/* dot Apply Assistant: content script (every frame). Runs only after you press Start (toolbar icon or panel button). */
(function () {
  if (globalThis.__dotApply) return;
  // never act inside third-party widgets (captchas, payment, video, analytics frames)
  if (window !== window.top && /(^|\.)(recaptcha\.net|hcaptcha\.com|google\.com|googleapis\.com|gstatic\.com|stripe\.com|doubleclick\.net|youtube\.com|vimeo\.com|facebook\.com|twitter\.com|cloudflare\.com|challenges\.cloudflare\.com)$/.test(location.hostname)) return;
  const C = globalThis.DotCore;
  const isTop = window === window.top;
  const S = { started: false, items: [], processed: new WeakSet(), setBy: new WeakMap(), observer: null, timer: null, profile: null, jobId: null, frameId: null, busy: false, resume: null, fixedOnly: false };
  globalThis.__dotApply = S;

  const send = (msg) => new Promise((res) => { try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; res(r); }); } catch { res(null); } });
  const COLORS = { filled: "#10b981", corrected: "#3b82f6", ai: "#8b5cf6", check: "#f59e0b", failed: "#ef4444", existing: "#94a3b8" };
  function outline(el, status) {
    if (!el?.style) return;
    if (!el.dataset.dotOutline) el.dataset.dotOutline = el.style.outline || "none";
    el.style.outline = `2px solid ${COLORS[status] || "#94a3b8"}`; el.style.outlineOffset = "2px";
  }
  function clearOutlines() { document.querySelectorAll("[data-dot-outline]").forEach((el) => { el.style.outline = el.dataset.dotOutline === "none" ? "" : el.dataset.dotOutline; delete el.dataset.dotOutline; }); }
  function targetEl(f) { return f.kind === "radio" || f.kind === "checkgroup" ? (f.group[0].closest("fieldset,[role=radiogroup]") || f.group[0].parentElement) : f.el; }

  function fieldState(field) {
    const el = field.el;
    if (field.group) return field.group.map((x) => x.checked ? "1" : "0").join("");
    return el.value ?? el.getAttribute("aria-valuetext") ?? el.textContent;
  }

  function report() {
    const rows = S.items.map((it, idx) => ({ idx, label: it.field.label || "(no label)", status: it.ui, value: it.shown ?? (it.value != null ? String(it.value) : ""), note: it.note || "",
      source: it.source, kind: it.kind, question: it.ui === "ai" || it.source === "ai" }));
    send({ cmd: "report", rows, url: location.href, title: document.title, platform: C.platform() });
  }

  async function ensureResume() {
    if (S.resume) return S.resume;
    const r = await send({ cmd: "resume", jobId: S.jobId });
    if (!r?.ok) return null;
    const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
    S.resume = { file: new File([bytes], r.filename || "vishal_sharma_resume.pdf", { type: "application/pdf" }), label: r.label, source: r.source };
    return S.resume;
  }

  async function processNew() {
    if (S.busy) { S.again = true; return; }
    S.busy = true;
    try {
      const visibleFields = C.scan();
      const fields = visibleFields.filter((f) => !S.processed.has(f.el));
      if (!fields.length) return;
      fields.forEach((f) => S.processed.add(f.el));
      const pendingElements = new Set(fields.map((f) => f.el));
      const plan = C.plan(visibleFields, S.profile, { jobPlatform: S.jobPlatform || "", platformName: C.platform() === "generic" ? "Company website" : C.platform()[0].toUpperCase() + C.platform().slice(1) }).filter((item) => pendingElements.has(item.field.el));
      // 1) fixed values from the profile: instant, no AI
      for (const it of plan) {
        S.items.push(it);
        // Re-scan after you edited a field we had filled: keep your edit, never overwrite it.
        const mine = S.setBy.get(it.field.el);
        if (mine !== undefined && (it.status === "correct" || it.status === "fill") && it.current && String(it.current) !== String(mine)) { it.status = "ok-existing"; it.note = "Kept your edit"; }
        if (it.status === "fill" || it.status === "correct") {
          const shown = await C.apply(it);
          if (shown) S.setBy.set(it.field.el, it.field.el.value ?? shown);
          it.shown = shown || it.value; it.ui = shown ? (it.status === "correct" ? "corrected" : "filled") : "failed";
          if (!shown) it.note = "Couldn’t set this field; please fill it";
          if (it.status === "correct" && shown) it.note = `Was “${String(it.current).slice(0, 60)}”`;
          if (shown && it.soft) { it.ui = "check"; it.note = it.soft; }
        } else if (it.status === "ok-existing") { it.ui = "existing"; it.shown = it.shown ?? String(it.current ?? ""); }
        else if (it.status === "check") it.ui = "check";
        else if (it.status === "resume") it.ui = "check";
        else if (it.status === "ai" || it.status === "pending") it.ui = "pending";
        else it.ui = null;
        if (it.ui) outline(targetEl(it.field), it.ui === "pending" ? "check" : it.ui);
      }
      S.items = S.items.filter((i) => i.ui);
      report();
      // 2) resume upload
      for (const it of plan.filter((i) => i.kind === "resume")) {
        const r = await ensureResume();
        if (!r) { it.ui = "check"; it.note = "No resume PDF found in the dashboard"; continue; }
        const ok = await C.setFile(it.field.el, r.file);
        it.ui = ok ? "filled" : "failed"; it.shown = ok ? `${r.file.name}${r.source === "job" ? "" : " (default resume)"}` : ""; it.note = ok ? r.label : "Upload blocked by the page; attach it yourself";
        outline(targetEl(it.field), it.ui);
      }
      report();
      // 3) written / chosen answers from the AI, one batch
      for (const it of plan) if (it.status === "ai" && it.field.kind === "combobox" && !it.field.options?.length) it.field.options = await C.peekOptions(it.field.el);
      const qs = C.questionsFor(plan);
      if (qs.length) {
        qs.forEach((q) => { q._item.ui = "pending"; q._item.note = "Writing answer…"; });
        report();
        const before = qs.map((q) => fieldState(q._item.field));
        const r = await send({ cmd: "answers", jobId: S.jobId, url: location.href, questions: qs.map((q) => ({ id: q.id, question: q.question, max_length: q.max_length, options: q.options })) });
        for (const [index, q] of qs.entries()) {
          const it = q._item; const a = r?.answers?.find((x) => x.id === q.id);
          if (!a || !a.answer) { it.ui = "check"; it.note = a?.warning || r?.error || "No answer; please fill it"; outline(targetEl(it.field), "check"); continue; }
          if (!S.started || !it.field.el.isConnected || !C.visible(it.field.el) || before[index] !== fieldState(it.field)) {
            it.ui = "check"; it.note = "Field changed while the AI was writing. Existing value kept."; continue;
          }
          const shown = await C.apply(it, a.answer);
          it.value = a.answer; it.shown = shown || a.answer; it.source = "ai";
          it.ui = shown ? "ai" : "check"; it.note = shown ? (a.warning || r?.fallback || "AI answer: read before submitting") : "Couldn’t place the answer; copy it from here";
          outline(targetEl(it.field), it.ui);
        }
        report();
      }
    } finally {
      S.busy = false;
      if (S.again) { S.again = false; setTimeout(processNew, 300); }
    }
  }

  function watch() {
    S.observer?.disconnect();
    S.observer = new MutationObserver(() => { clearTimeout(S.timer); S.timer = setTimeout(() => { if (S.started) processNew(); }, 700); });
    S.observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  async function start(opts = {}) {
    const init = await send({ cmd: "session", fresh: true });
    if (!init?.ok) { if (isTop) Panel.error(init?.error || "Open the extension options and add your dashboard token."); return; }
    const profileChanged = S.profile && JSON.stringify(S.profile) !== JSON.stringify(init.profile);
    S.profile = init.profile; S.jobId = init.jobId || null; S.started = true;
    S.jobPlatform = (init.matches || []).find((m) => m.id === S.jobId)?.platform || "";
    if (opts.rescan || profileChanged) { S.processed = new WeakSet(); S.items = []; clearOutlines(); }
    watch();
    await processNew();
  }

  function stop() { S.started = false; S.observer?.disconnect(); clearOutlines(); Panel.remove(); }

  async function regen(idx) {
    const it = S.items[idx]; if (!it) return;
    const before = fieldState(it.field);
    it.ui = "pending"; it.note = "Rewriting…"; report();
    const r = await send({ cmd: "answers", jobId: S.jobId, url: location.href, questions: [{ id: "q", question: C.questionText(it.field), max_length: Number.isInteger(it.field.maxLength) ? Math.min(it.field.maxLength, 20000) : null, options: it.field.options || null }] });
    const a = r?.answers?.[0];
    if (!S.started || !it.field.el.isConnected || !C.visible(it.field.el) || before !== fieldState(it.field)) { it.ui = "check"; it.note = "Field changed while the AI was writing. Existing value kept."; }
    else if (a?.answer) { const shown = await C.apply(it, a.answer); it.value = a.answer; it.shown = shown || a.answer; it.ui = shown ? "ai" : "check"; it.note = a.warning || r?.fallback || "AI answer: read before submitting"; }
    else { it.ui = "check"; it.note = a?.warning || r?.error || "No answer"; }
    outline(targetEl(it.field), it.ui); report();
  }
  async function setValue(idx, value) {
    const it = S.items[idx]; if (!it) return;
    const shown = await C.apply(it, value); it.value = value; it.shown = shown || value; it.ui = shown ? (it.source === "ai" ? "ai" : "filled") : "failed";
    it.note = shown ? "Edited in the panel" : "Couldn’t set this field"; outline(targetEl(it.field), it.ui); report();
  }
  function jump(idx) {
    const el = targetEl(S.items[idx]?.field); if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus?.({ preventScroll: true });
    const o = el.style.boxShadow; el.style.boxShadow = "0 0 0 6px rgba(99,102,241,.35)"; setTimeout(() => { el.style.boxShadow = o; }, 1400);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    (async () => {
      if (msg.cmd === "start") { if (isTop) await Panel.mount(); await start(msg); reply({ ok: true }); return; }
      if (msg.cmd === "job") { S.jobId = msg.jobId; S.resume = null; reply({ ok: true }); return; }
      if (msg.cmd === "rescan") { await start({ rescan: true }); reply({ ok: true }); return; }
      if (msg.cmd === "stop") { stop(); reply({ ok: true }); return; }
      if (msg.cmd === "jump") { jump(msg.idx); reply({ ok: true }); return; }
      if (msg.cmd === "regen") { await regen(msg.idx); reply({ ok: true }); return; }
      if (msg.cmd === "set") { await setValue(msg.idx, msg.value); reply({ ok: true }); return; }
      if (msg.cmd === "capture") { reply({ fields: C.capture(C.scan()), url: location.href }); return; }
      if (msg.cmd === "rows" && isTop) { Panel.update(msg); reply({ ok: true }); return; }
      reply({ ok: false });
    })();
    return true;
  });

  // ---------------- the panel (top frame only, in a shadow root so the page's CSS can't break it) ----------------
  const Panel = {
    host: null, root: null, frames: new Map(), session: null,
    async mount() {
      if (this.host?.isConnected) return;
      this.host = document.createElement("div"); this.host.id = "dot-apply-panel-host";
      this.host.style.cssText = "all:initial;position:fixed;top:12px;right:12px;z-index:2147483647;";
      this.root = this.host.attachShadow({ mode: "open" });
      this.root.innerHTML = `<style>${CSS_TEXT}</style><div class="p"><header><b>dot</b> Apply Assistant <span class="plat"></span><button class="x" title="Close and stop">✕</button></header>
        <div class="job"></div><div class="sum"></div><div class="err"></div><div class="list"></div>
        <footer><button class="rescan">Re-scan &amp; fill</button><button class="capture" title="Send this form's structure (no answers) to dot">Capture for dot</button><button class="applied primary">Mark applied</button></footer>
        <p class="foot">dot never presses Submit. Review the yellow and purple fields, then submit yourself.</p></div>`;
      document.documentElement.appendChild(this.host);
      const $ = (s) => this.root.querySelector(s);
      $(".x").onclick = () => send({ cmd: "broadcast", payload: { cmd: "stop" } });
      $(".rescan").onclick = () => send({ cmd: "broadcast", payload: { cmd: "rescan" } });
      $(".capture").onclick = async () => { const r = await send({ cmd: "capture" }); this.toast(r?.ok ? `Form sent to dot (${r.count} fields). Thanks!` : r?.error || "Capture failed"); };
      $(".applied").onclick = async () => {
        if (!this.session?.jobId) { this.toast("Pick the job first"); return; }
        if (!confirm("Mark this job as Applied in Company Records? Only do this after you have submitted the application.")) return;
        const r = await send({ cmd: "applied", jobId: this.session.jobId, url: location.href });
        this.toast(r?.ok ? (r.changed ? "Marked Applied in the dashboard" : `Already ${r.stage}`) : r?.error || "Couldn’t update the dashboard");
      };
      this.session = await send({ cmd: "session" });
      this.renderJob();
    },
    remove() { this.host?.remove(); this.host = null; },
    error(t) { this.mount().then(() => { this.root.querySelector(".err").textContent = t; }); },
    toast(t) { const e = this.root.querySelector(".err"); e.textContent = t; e.classList.add("ok"); setTimeout(() => { e.textContent = ""; e.classList.remove("ok"); }, 4000); },
    renderJob() {
      const s = this.session || {}; const box = this.root.querySelector(".job");
      const opts = (s.matches || []).map((m) => `<option value="${m.id}" ${m.id === s.jobId ? "selected" : ""}>${esc(m.company)} — ${esc(m.title)}</option>`).join("");
      box.innerHTML = `<label>Job <select class="jobsel"><option value="">${s.jobId ? "" : "Pick the job for this form…"}</option>${opts}</select></label>
        <div class="srch"><input class="q" placeholder="Search your jobs (company or title)"><button class="go">Find</button></div>
        <small>${s.jobId ? (s.confident ? "Matched to this page automatically." : "Chosen job. Answers and resume use it.") : "Without a job, answers stay general and your default resume is used."}</small>`;
      const sel = box.querySelector(".jobsel");
      sel.onchange = async () => { await send({ cmd: "setJob", jobId: sel.value || null }); this.session = await send({ cmd: "session" }); this.renderJob(); this.toast("Job set. Press Re-scan & fill to rewrite answers for it."); };
      box.querySelector(".go").onclick = async () => {
        const q = box.querySelector(".q").value.trim(); if (!q) return;
        const r = await send({ cmd: "search", q }); this.session.matches = r?.matches || []; this.renderJob();
        if (!r?.matches?.length) this.toast("No matching job in the dashboard");
      };
      this.root.querySelector(".plat").textContent = C.platform();
    },
    update({ frameId, rows }) {
      if (!this.root) return;
      this.frames.set(frameId, rows);
      const all = [...this.frames.entries()].flatMap(([fid, rs]) => rs.map((r) => ({ ...r, frameId: fid })));
      const cnt = (s) => all.filter((r) => r.status === s).length;
      this.root.querySelector(".sum").innerHTML = `<span class="g">${cnt("filled") + cnt("existing")} filled</span><span class="b">${cnt("corrected")} corrected</span><span class="v">${cnt("ai")} AI answers</span><span class="y">${cnt("check") + cnt("pending")} for you</span><span class="r">${cnt("failed")} failed</span>`;
      const order = { failed: 0, check: 1, pending: 2, ai: 3, corrected: 4, filled: 5, existing: 6 };
      const list = this.root.querySelector(".list"); const keepOpen = new Set([...list.querySelectorAll("details[open]")].map((d) => d.dataset.k));
      list.innerHTML = all.sort((a, b) => order[a.status] - order[b.status]).map((r) => {
        const k = `${r.frameId}:${r.idx}`;
        const edit = (r.status === "ai" || r.status === "check" || r.status === "failed") ? `<details data-k="${k}" ${keepOpen.has(k) ? "open" : ""}><summary>Edit</summary><textarea>${esc(r.value)}</textarea><button data-a="set">Use this</button>${r.question ? '<button data-a="regen">Rewrite with AI</button>' : ""}</details>` : "";
        return `<div class="row ${r.status}" data-f="${r.frameId}" data-i="${r.idx}"><div class="lab" title="Show on page">${esc(r.label)}</div>
          <div class="val">${esc(r.value).slice(0, 400) || "<i>empty</i>"}</div>${r.note ? `<div class="note">${esc(r.note)}</div>` : ""}${edit}</div>`;
      }).join("") || "<p class='none'>No form fields found here yet. Open the application form, then press Re-scan &amp; fill.</p>";
      list.querySelectorAll(".row").forEach((row) => {
        const frameId = Number(row.dataset.f), idx = Number(row.dataset.i);
        row.querySelector(".lab").onclick = () => send({ cmd: "toFrame", frameId, payload: { cmd: "jump", idx } });
        row.querySelector("[data-a=set]")?.addEventListener("click", () => send({ cmd: "toFrame", frameId, payload: { cmd: "set", idx, value: row.querySelector("textarea").value } }));
        row.querySelector("[data-a=regen]")?.addEventListener("click", () => send({ cmd: "toFrame", frameId, payload: { cmd: "regen", idx } }));
      });
    },
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CSS_TEXT = `
  .p{font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;width:380px;max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 12px 40px rgba(15,23,42,.22);overflow:hidden}
  header{display:flex;align-items:center;gap:6px;padding:10px 12px;background:#4f46e5;color:#fff;font-size:14px}
  header .plat{font-size:11px;background:rgba(255,255,255,.2);border-radius:6px;padding:1px 6px}
  header .x{margin-left:auto;background:transparent;border:0;color:#fff;font-size:15px;cursor:pointer}
  .job{padding:8px 12px;border-bottom:1px solid #f1f5f9;display:flex;flex-direction:column;gap:4px}.job select,.job input{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:5px 6px;font:inherit}
  .job label{display:flex;flex-direction:column;gap:2px;font-weight:600}.job small{color:#64748b}.srch{display:flex;gap:4px}.srch input{flex:1}
  .sum{display:flex;flex-wrap:wrap;gap:4px;padding:6px 12px}.sum span{border-radius:999px;padding:1px 8px;font-size:11px}
  .g{background:#ecfdf5;color:#047857}.b{background:#eff6ff;color:#1d4ed8}.v{background:#f5f3ff;color:#6d28d9}.y{background:#fffbeb;color:#b45309}.r{background:#fef2f2;color:#b91c1c}
  .err{padding:0 12px;color:#b91c1c;min-height:0}.err.ok{color:#047857}.err:not(:empty){padding:6px 12px}
  .list{overflow:auto;padding:4px 8px 8px;flex:1}.none{color:#64748b;padding:8px}
  .row{border-left:4px solid #94a3b8;background:#f8fafc;border-radius:8px;padding:6px 8px;margin:6px 0}
  .row.filled{border-color:#10b981}.row.corrected{border-color:#3b82f6}.row.ai{border-color:#8b5cf6;background:#faf5ff}.row.check,.row.pending{border-color:#f59e0b;background:#fffbeb}.row.failed{border-color:#ef4444;background:#fef2f2}
  .lab{font-weight:600;cursor:pointer}.lab:hover{text-decoration:underline}.val{color:#334155;white-space:pre-wrap;word-break:break-word;max-height:120px;overflow:auto}.note{color:#64748b;font-size:11px;margin-top:2px}
  details summary{cursor:pointer;color:#4f46e5;font-size:12px}details textarea{width:100%;box-sizing:border-box;min-height:90px;margin:4px 0;font:inherit;border:1px solid #cbd5e1;border-radius:6px;padding:4px}
  button{font:inherit;border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:5px 8px;cursor:pointer;margin-right:4px}button.primary{background:#4f46e5;color:#fff;border-color:#4f46e5}
  footer{display:flex;gap:4px;padding:8px 12px;border-top:1px solid #f1f5f9}footer button{flex:1;margin:0}.foot{margin:0;padding:0 12px 8px;color:#64748b;font-size:11px}`;
})();
