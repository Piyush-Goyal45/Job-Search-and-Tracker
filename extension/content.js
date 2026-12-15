/* dot Apply Assistant: content script (every frame). Runs only after you press Start (toolbar icon or panel button). */
(function () {
  if (globalThis.__dotApply) return;
  // never act inside third-party widgets (captchas, payment, video, analytics frames)
  if (window !== window.top && /(^|\.)(recaptcha\.net|hcaptcha\.com|google\.com|googleapis\.com|gstatic\.com|stripe\.com|doubleclick\.net|youtube\.com|vimeo\.com|facebook\.com|twitter\.com|cloudflare\.com|challenges\.cloudflare\.com)$/.test(location.hostname)) return;
  const C = globalThis.DotCore;
  // Stages at or after Applied: the panel shows "✓ … in your dashboard" and the Mark applied button is switched off.
  const DONE_STAGES = ["applied", "screening", "interview", "offer", "rejected", "ghosted"];
  const stageName = (st) => (st ? String(st).charAt(0).toUpperCase() + String(st).slice(1) : "");
  const shortDate = (d) => { if (!d) return ""; const t = new Date(d); return isNaN(t) ? "" : t.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
  const VERSION = (() => { try { return chrome.runtime.getManifest?.()?.version || ""; } catch { return ""; } })();
  const isTop = window === window.top;
  const S = { started: false, items: [], processed: new WeakSet(), touched: new WeakSet(), setBy: new WeakMap(), observer: null, timer: null, profile: null, jobId: null, frameId: null, busy: false, resume: null, fixedOnly: false };
  globalThis.__dotApply = S;

  // LinkedIn shows a list and one job beside it, and the address changes as you click jobs without loading a new page.
  // While the panel is open, follow that: when the job id changes, look the new job up in the dashboard.
  let watchedJob = "", watchTimer = null;
  function watchLinkedInJob() {
    if (!isTop || watchTimer || !C.linkedinJobId()) return;
    watchedJob = C.linkedinJobId();
    watchTimer = setInterval(async () => {
      if (!Panel.host?.isConnected) { clearInterval(watchTimer); watchTimer = null; return; }
      const id = C.linkedinJobId();
      if (!id || id === watchedJob) return;
      watchedJob = id;
      await send({ cmd: "rematch", url: location.href });
      await Panel.refresh();
    }, 1500);
  }

  /**
   * The posting on this page. On LinkedIn the logged-in page has no job data and changes its layout often, so the job is read
   * from LinkedIn's public page for the same job id (same site, no login needed); if that fails, from the page itself.
   */
  async function readJobNow() {
    const id = C.linkedinJobId();
    let why = "";
    if (id) {
      // LinkedIn sometimes answers "429: too many requests" when several job pages are read close together: wait and try once more.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await fetch(`/jobs-guest/jobs/api/jobPosting/${id}`, { credentials: "omit" });
          if (r.ok) {
            const j = C.parseLinkedInGuest(await r.text(), id);
            if (j.title && j.company) return j;
            why = "LinkedIn's job page had no title or company"; break;
          }
          why = r.status === 429 ? "LinkedIn's job page was busy (HTTP 429)" : `LinkedIn's job page answered HTTP ${r.status}`;
          if (r.status !== 429) break;
        } catch { why = "LinkedIn's job page could not be reached"; break; }
        if (attempt === 0) await C.sleep(2000);
      }
    }
    const job = C.readJob();
    if (why) job.why = why;
    return job;
  }

  const send = (msg) => new Promise((resolve) => {
    const finish = (response) => { clearTimeout(timer); resolve(response); };
    const timer = setTimeout(() => finish({ ok: false, error: "No response from the extension. Try again." }), 70_000);
    try {
      chrome.runtime.sendMessage(msg, (response) => {
        const error = chrome.runtime.lastError;
        finish(error ? { ok: false, error: "The extension connection was interrupted. Refresh the page and try again." } : response);
      });
    } catch { finish({ ok: false, error: "The extension connection was interrupted. Refresh the page and try again." }); }
  });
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
      source: it.source, kind: it.kind, canAsk: C.canAsk(it), working: !!it.asking, draft: it.draft || "" }));
    send({ cmd: "report", rows, url: location.href, title: document.title, platform: C.platform() });
  }

  // Anything you type, pick or click is yours: dot never writes to it again (not on Start, not on Fill new fields).
  const PANEL_ID = "dot-apply-panel-host";
  function noteUserEdit(e) {
    if (!e.isTrusted) return;
    if (e.type === "keydown" && (e.key === "Tab" || e.key === "Shift" || e.key === "Alt" || e.key === "Control" || e.key === "Meta")) return;
    const path = e.composedPath();
    if (path.some((n) => n.id === PANEL_ID)) return;
    for (const n of path) { if (n === document.body || n === document.documentElement || n === document) break; if (n.nodeType === 1) S.touched.add(n); }
  }
  const EDIT_EVENTS = ["input", "change", "keydown", "pointerdown"];
  let tracking = false;
  function trackEdits(on) {
    if (on === tracking) return; tracking = on;
    for (const t of EDIT_EVENTS) (on ? document.addEventListener : document.removeEventListener).call(document, t, noteUserEdit, true);
  }
  const isTouched = (f) => (f.group?.length ? f.group : [f.el]).some((el) => S.touched.has(el));

  async function ensureResume() {
    if (S.resume) return S.resume;
    const r = await send({ cmd: "resume", jobId: S.jobId });
    if (!r?.ok) return null;
    const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
    S.resume = { file: new File([bytes], r.filename || "resume.pdf", { type: "application/pdf" }), label: r.label, source: r.source };
    return S.resume;
  }

  async function processNew() {
    if (S.busy) { S.again = true; return; }
    S.busy = true;
    try {
      const visibleFields = C.scan().filter((f) => !isTouched(f));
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
        else if (it.status === "ai" || it.status === "pending") { it.ui = C.canAsk(it) ? "pending" : "check"; if (!C.canAsk(it)) it.note = "This field needs your review."; }
        else it.ui = null;
        if (it.ui) outline(targetEl(it.field), it.ui === "pending" ? "check" : it.ui);
      }
      for (const it of S.items) if (!it.ui && C.canAsk(it)) {
        it.ui = "check"; it.note = "Ask dot for a draft if you need one.";
      }
      S.items = S.items.filter((i) => i.ui);
      report();
      // 1b) fields you had to type yourself on an earlier application: fill them from your saved answers (no AI)
      await recallFields(plan.filter((it) => it.ui === "check" && C.canAsk(it) && !isTouched(it.field) && !String(fieldState(it.field) ?? "").trim()));
      // 2) resume upload
      for (const it of plan.filter((i) => i.kind === "resume")) {
        const r = await ensureResume();
        if (!r) { it.ui = "check"; it.note = "No resume PDF found in the dashboard"; continue; }
        const ok = await C.setFile(it.field.el, r.file);
        it.ui = ok ? "filled" : "failed"; it.shown = ok ? `${r.file.name}${r.source === "job" ? "" : " (default resume)"}` : ""; it.note = ok ? r.label : "Upload blocked by the page; attach it yourself";
        outline(targetEl(it.field), it.ui);
      }
      report();
      // Keep automatic answers. Send independent batches so a long form cannot exceed the API's batch limit.
      const ai = plan.filter((item) => item.status === "ai" && C.canAsk(item));
      for (let offset = 0; S.started && offset < ai.length; offset += 8) {
        await askFields(ai.slice(offset, offset + 8).filter((item) => !item.askedManually));
      }
    } finally {
      S.busy = false;
      if (S.again) { S.again = false; setTimeout(processNew, 300); }
    }
  }

  async function start(opts = {}) {
    const init = await send({ cmd: "session", fresh: true });
    if (!init?.ok) { if (isTop) Panel.error(init?.error || "Open the extension options and add your dashboard token."); return; }
    const profileChanged = S.profile && JSON.stringify(S.profile) !== JSON.stringify(init.profile);
    S.profile = init.profile; S.jobId = init.jobId || null; S.started = true;
    S.jobPlatform = (init.matches || []).find((m) => m.id === S.jobId)?.platform || "";
    if (opts.rescan || profileChanged) { S.processed = new WeakSet(); S.items = []; clearOutlines(); }
    trackEdits(true);
    await processNew();   // one pass over what is on screen now. dot does not keep watching the page.
  }

  function stop() { S.started = false; S.again = false; clearTimeout(S.timer); focused = null; askMarker?.remove(); trackEdits(false); clearOutlines(); Panel.remove(); Panel.frames.clear(); }

  let focused = null;
  let askMarker = null;
  function showAskMarker() {
    if (!focused || !S.started || !C.canAsk(focused) || !C.visible(focused.field.el)) { askMarker?.remove(); return; }
    const box = targetEl(focused.field).getBoundingClientRect();
    if (box.bottom < 0 || box.top >= innerHeight || box.right < 0 || box.left >= innerWidth) { askMarker?.remove(); return; }
    if (!askMarker?.isConnected) {
      askMarker = document.createElement("div");
      askMarker.id = "dot-ask-marker";
      askMarker.style.cssText = "all:initial;position:fixed;z-index:2147483646";
      const root = askMarker.attachShadow({ mode: "open" });
      const button = document.createElement("button");
      button.type = "button";
      button.style.cssText = "font:600 12px system-ui;padding:5px 9px;background:#4f46e5;color:white;border:0;border-radius:7px;cursor:pointer";
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => { if (focused) regen(S.items.indexOf(focused)); });
      root.appendChild(button); askMarker.button = button;
      document.documentElement.append(askMarker);
    }
    askMarker.button.textContent = focused.asking ? "Asking dot…" : "Ask dot";
    askMarker.button.disabled = !!focused.asking;
    askMarker.style.left = `${Math.max(8, Math.min(box.right - 78, innerWidth - 92))}px`;
    askMarker.style.top = `${Math.max(8, box.bottom + 4 > innerHeight - 28 ? box.top - 26 : box.bottom + 4)}px`;
  }
  document.addEventListener("focusin", (event) => {
    if (event.target === askMarker) return;
    focused = S.items.find((item) => item.field.el === event.target || item.field.el.contains(event.target));
    showAskMarker();
  });
  window.addEventListener("scroll", showAskMarker, { passive: true, capture: true });
  window.addEventListener("resize", showAskMarker, { passive: true });

  async function recallFields(items) {
    if (!items.length) return;
    const batch = items.map((it, i) => ({ it, q: C.questionFor(it, `r${i}`) })).filter((b) => b.q.question.trim().length >= 2);
    if (!batch.length) return;
    const r = await send({ cmd: "recall", questions: batch.map((b) => ({ id: b.q.id, question: b.q.question })) });
    const got = new Map((r?.answers || []).map((a) => [a.id, a.answer]));
    for (const { it, q } of batch) {
      const answer = got.get(q.id);
      if (!answer || isTouched(it.field)) continue;
      const shown = await C.apply(it, answer);
      if (!shown) continue;
      it.shown = shown; it.value = answer; it.source = "saved"; it.ui = "ai";
      S.setBy.set(it.field.el, fieldState(it.field));
      it.note = "Your saved answer from an earlier application: check it fits.";
      outline(targetEl(it.field), "ai");
    }
    report();
  }

  /** What you typed or chose yourself in fields dot couldn't fill (or rewrote), to remember for next time. */
  function typedAnswers() {
    const out = [];
    for (const it of S.items) {
      const el = it.field.el;
      if (!el || !C.canAsk(it) || !(isTouched(it.field) || it.ui === "check")) continue;
      const value = el.tagName === "SELECT" ? (el.selectedOptions?.[0]?.text || "") : typeof el.value === "string" ? el.value : (el.isContentEditable ? el.innerText : "");
      const question = C.questionFor(it, "x").question;
      if (value.trim() && question.trim().length >= 2 && !/^(select|choose|--)/i.test(value.trim())) out.push({ question: question.slice(0, 2000), answer: value.trim().slice(0, 10000) });
    }
    return out;
  }

  async function askFields(items, manual = false) {
    const jobId = S.jobId;
    const batch = items.filter((it) => !it.asking && C.canAsk(it) && C.visible(it.field.el)).map((it, index) => {
      const before = fieldState(it.field);
      it.asking = true; it.ui = "pending"; it.note = "Asking dot…"; it.draft = "";
      return { it, id: `q${index}`, before };
    });
    if (!batch.length) return;
    report(); showAskMarker();
    try {
      for (const { it } of batch) {
        if (it.field.kind === "combobox" && !it.field.options?.length) it.field.options = await C.peekOptions(it.field.el);
      }
      const payload = batch.map(({ it, id }) => C.questionFor(it, id)).filter((q) => q.question.trim().length >= 2);
      const page = new URL(location.href); page.search = ""; page.hash = "";
      const reply = payload.length ? await send({ cmd: "answers", jobId, url: page.href, manual, questions: payload }) : null;
      for (const { it, id, before } of batch) {
        const answer = reply?.answers?.find((row) => row.id === id);
        if (!answer?.answer) { it.ui = "check"; it.note = answer?.warning || reply?.error || "No usable answer returned. Click Ask dot to try this question on its own."; }
        else if (!S.started || S.jobId !== jobId || !C.visible(it.field.el) || before !== fieldState(it.field) ||
          (manual && before && before !== S.setBy.get(it.field.el))) {
          it.ui = "check"; it.note = "Existing value kept. Review the draft below."; it.draft = answer.answer;
        } else {
          const shown = await C.apply(it, answer.answer);
          if (shown) {
            it.shown = shown; it.value = answer.answer; it.source = "ai";
            S.setBy.set(it.field.el, fieldState(it.field)); it.ui = "ai";
            it.note = answer.saved ? "Your saved answer from an earlier application: check it fits." : (reply?.fallback || "AI answer: read before submitting.");
          } else {
            it.ui = "check"; it.note = "Couldn’t place this answer. Copy the draft or try again."; it.draft = answer.answer;
          }
        }
        if (S.started) outline(targetEl(it.field), it.ui);
      }
    } catch {
      for (const { it } of batch) { it.ui = "check"; it.note = "Couldn’t finish this answer. Click Ask dot to retry."; }
    } finally {
      for (const { it } of batch) {
        it.asking = false;
        if (it.ui === "pending") { it.ui = "check"; it.note = "Couldn’t finish this answer. Click Ask dot to retry."; }
      }
      if (S.started) { report(); showAskMarker(); }
    }
  }
  async function regen(idx) {
    const it = S.items[idx];
    if (!S.started || !it || it.asking || !C.canAsk(it)) return;
    it.askedManually = true;
    await askFields([it], true);
  }
  async function setValue(idx, value) {
    const it = S.items[idx]; if (!it) return;
    const shown = await C.apply(it, value); it.value = value; it.shown = shown || value; it.ui = shown ? (it.source === "ai" ? "ai" : "filled") : "failed";
    it.note = shown ? "Edited in the panel" : "Couldn’t set this field"; outline(targetEl(it.field), it.ui); report();
  }
  function jump(idx) {
    const field = S.items[idx]?.field; if (!field) return;
    const el = targetEl(field); if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus?.({ preventScroll: true });
    const o = el.style.boxShadow; el.style.boxShadow = "0 0 0 6px rgba(99,102,241,.35)"; setTimeout(() => { el.style.boxShadow = o; }, 1400);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    (async () => {
      if (msg.cmd === "open") { if (isTop) { const fresh = !Panel.host?.isConnected; await Panel.mount(); if (!fresh) await Panel.refresh(); watchLinkedInJob(); } trackEdits(true); reply({ ok: true }); return; }   // panel only: nothing is filled until you press Start
      if (msg.cmd === "start") { if (isTop) await Panel.mount(); await start(msg); reply({ ok: true }); return; }
      if (msg.cmd === "job") { S.jobId = msg.jobId; S.resume = null; reply({ ok: true }); return; }
      if (msg.cmd === "remember") { const answers = typedAnswers(); if (answers.length) await send({ cmd: "remember", jobId: msg.jobId, url: msg.url, answers }); reply({ ok: true }); return; }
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
      this.root.innerHTML = `<style>${CSS_TEXT}</style><div class="p"><header><b>dot</b> Apply Assistant <span class="plat"></span> ${VERSION ? `<small class="ver" title="Extension version">v${esc(VERSION)}</small>` : ""}<button class="x" title="Close and stop">✕</button></header>
        <div class="job"></div><div class="sum"><span class="y">Not started. Pick the job, then press Start.</span></div><div class="err"></div><div class="ask" hidden></div><div class="list"></div>
        <footer><button class="startbtn primary">Start</button><button class="rescan" hidden>Fill new fields</button><button class="capture" title="Send this form's structure (no answers) to dot">Capture for dot</button><button class="applied primary">Mark applied</button></footer>
        <p class="foot">Press <b>Start</b> to fill what is on screen once. dot then leaves the page alone: it does not watch it, and it never changes a field you edited. Press <b>✕</b> to close. dot never presses Submit.</p></div>`;
      document.documentElement.appendChild(this.host);
      const $ = (s) => this.root.querySelector(s);
      $(".x").onclick = () => send({ cmd: "broadcast", payload: { cmd: "stop" } });
      $(".startbtn").onclick = () => { this.root.querySelector(".startbtn").hidden = true; this.root.querySelector(".rescan").hidden = false; send({ cmd: "broadcast", payload: { cmd: "start" } }); };
      $(".rescan").onclick = () => send({ cmd: "broadcast", payload: { cmd: "rescan" } });
      $(".capture").onclick = async () => { const r = await send({ cmd: "capture" }); this.toast(r?.ok ? `Form sent to dot (${r.count} fields). Thanks!` : r?.error || "Capture failed"); };
      $(".applied").onclick = async () => {
        if (!this.session?.jobId) {
          const job = await readJobNow();
          if (!job.title || !job.company) { this.toast("This job isn't in your dashboard yet. Press Save this job, check the details, then Mark applied."); this.showSave(job); return; }
          if (!(await this.ask(`This job isn't in your dashboard yet. Save “${job.company} — ${job.title}” and mark it Applied? Only do this after you have submitted the application.`, "Yes, save and mark applied"))) return;
          const saved = await send({ cmd: "saveJob", job: this.payload(job) });
          if (!saved?.ok) { this.toast(saved?.error || "Couldn’t save the job"); return; }
          this.session = await send({ cmd: "session" }); this.renderJob();
        } else if (!(await this.ask("Mark this job as Applied in your dashboard? Only do this after you have submitted the application.", "Yes, mark applied"))) return;
        const r = await send({ cmd: "applied", jobId: this.session.jobId, url: location.href });
        if (r?.ok) {   // show the new stage in the panel straight away, and keep it there
          const id = this.session.jobId;
          this.session.matches = (this.session.matches || []).map((m) => m.id === id ? { ...m, stage: r.stage, applied_at: r.applied_at ?? m.applied_at ?? new Date().toISOString() } : m);
          this.renderJob();
        }
        this.toast(r?.ok ? (r.changed ? "Marked Applied in your dashboard" : `Already ${stageName(r.stage)} in your dashboard`) : r?.error || "Couldn’t update the dashboard");
        if (r?.ok) send({ cmd: "rememberAll", jobId: this.session.jobId, url: location.href });   // what you typed yourself is filled for you next time
      };
      this.session = await send({ cmd: "session" });
      this.renderJob();
    },
    remove() { this.host?.remove(); this.host = null; },
    async refresh() { if (!this.root) return; this.session = await send({ cmd: "session" }); this.renderJob(); },
    error(t) { this.mount().then(() => { this.root.querySelector(".err").textContent = t; }); },
    /** A yes/cancel question inside the panel (instead of Chrome's "www.site.com says" pop-up). Resolves true on yes. */
    ask(text, yes) {
      const box = this.root.querySelector(".ask");
      box.innerHTML = `<p>${esc(text)}</p><button class="yes primary">${esc(yes)}</button><button class="no">Cancel</button>`;
      box.hidden = false;
      return new Promise((res) => {
        const done = (v) => { box.hidden = true; box.innerHTML = ""; res(v); };
        box.querySelector(".yes").onclick = () => done(true);
        box.querySelector(".no").onclick = () => done(false);
      });
    },
    toast(t) { const e = this.root.querySelector(".err"); e.textContent = t; e.classList.add("ok"); setTimeout(() => { e.textContent = ""; e.classList.remove("ok"); }, 4000); },
    renderJob() {
      const s = this.session || {}; const box = this.root.querySelector(".job");
      const opts = (s.matches || []).map((m) => `<option value="${m.id}" ${m.id === s.jobId ? "selected" : ""}>${esc(m.company)} — ${esc(m.title)}${m.stage ? ` (${stageName(m.stage)})` : ""}</option>`).join("");
      const cur = (s.matches || []).find((m) => m.id === s.jobId);
      const done = Boolean(s.jobId && cur && DONE_STAGES.includes(cur.stage));
      const btn = this.root.querySelector(".applied");
      if (btn) { btn.disabled = done; btn.textContent = done ? "Applied ✓" : "Mark applied"; }
      box.innerHTML = `<label>Job <select class="jobsel"><option value="">${s.jobId ? "" : "Pick the job for this form…"}</option>${opts}</select></label>
        <div class="srch"><input class="q" placeholder="Search your jobs (company or title)"><button class="go">Find</button></div>
        <small>${s.jobId ? (s.linked === "opener" ? "Linked to the job from the tab that opened this page. Change it if that's wrong." : s.linked === "recent" ? "Linked to the job you saved a few minutes ago. Change it if that's wrong." : s.confident ? "Matched to this page automatically." : "Chosen job. Answers and resume use it.") : "Without a job, answers stay general and your default resume is used."}</small>
        ${done ? `<div class="done">✓ ${esc(stageName(cur.stage))} in your dashboard${shortDate(cur.applied_at) ? ` (applied ${esc(shortDate(cur.applied_at))})` : ""}</div>` : ""}
        ${s.jobId ? "" : `<button class="savejob">Save this job</button>`}<div class="saveform" hidden></div>`;
      const sel = box.querySelector(".jobsel");
      sel.onchange = async () => { await send({ cmd: "setJob", jobId: sel.value || null }); this.session = await send({ cmd: "session" }); this.renderJob(); this.toast("Job set. After Start, press Fill new fields to rewrite answers for it."); };
      box.querySelector(".go").onclick = async () => {
        const q = box.querySelector(".q").value.trim(); if (!q) return;
        const r = await send({ cmd: "search", q }); this.session.matches = r?.matches || []; this.renderJob();
        if (!r?.matches?.length) this.toast("No matching job in the dashboard");
      };
      box.querySelector(".savejob")?.addEventListener("click", async () => this.showSave(await readJobNow()));
      this.root.querySelector(".plat").textContent = C.platform();
    },
    /** The posting as read from the page, for you to check before it goes to the dashboard. */
    showSave(job) {
      const f = this.root.querySelector(".saveform"); if (!f) return;
      this.draftJob = job;
      f.hidden = false;
      f.innerHTML = `<small>${job.found === "structured" ? "Read from the page's job data." : job.found === "linkedin" ? "Read from LinkedIn's job page." : job.found === "linkedin-page" ? `Read from this LinkedIn page${job.why ? ` (${esc(job.why)})` : ""}: check these.` : `Read from the page heading${job.why ? ` (${esc(job.why)})` : ""}: check these.`} ${job.jd_text ? `Description: ${job.jd_text.length.toLocaleString()} characters.` : "No description found."}</small>
        <label>Title <input class="t" value="${esc(job.title)}"></label><label>Company <input class="c" value="${esc(job.company)}"></label>
        <label>Location <input class="l" value="${esc(job.location)}" placeholder="${job.remote ? "Remote" : "City"}"></label>
        ${job.salary ? `<small>Salary: ${esc(job.salary)}</small>` : ""}<button class="dosave primary">Save to dashboard</button>`;
      f.querySelector(".dosave").onclick = async () => {
        const edited = { ...this.draftJob, title: f.querySelector(".t").value.trim(), company: f.querySelector(".c").value.trim(), location: f.querySelector(".l").value.trim() };
        if (!edited.title || !edited.company) { this.toast("Title and company are needed"); return; }
        const r = await send({ cmd: "saveJob", job: this.payload(edited) });
        if (!r?.ok) { this.toast(r?.error || "Couldn’t save the job"); return; }
        this.session = await send({ cmd: "session" }); this.renderJob();
        this.toast(r.created ? "Saved to your dashboard (stage Saved)" : `Already in your dashboard (${r.job.stage})`);
      };
    },
    payload(j) {
      const u = new URL(j.url); u.hash = "";
      return { url: u.href, title: j.title.slice(0, 300), company: j.company.slice(0, 200), location: (j.location || (j.remote ? "Remote" : "")).slice(0, 200),
        remote: Boolean(j.remote), salary: (j.salary || "").slice(0, 300), posted: j.posted || "", jd_text: (j.jd_text || "").slice(0, 60000), found: j.found };
    },
    update({ frameId, rows }) {
      if (!this.root) return;
      this.frames.set(frameId, rows);
      this.root.querySelector(".startbtn").hidden = true; this.root.querySelector(".rescan").hidden = false;
      const all = [...this.frames.entries()].flatMap(([fid, rs]) => rs.map((r) => ({ ...r, frameId: fid })));
      const cnt = (s) => all.filter((r) => r.status === s).length;
      this.root.querySelector(".sum").innerHTML = `<span class="g">${cnt("filled") + cnt("existing")} filled</span><span class="b">${cnt("corrected")} corrected</span><span class="v">${cnt("ai")} AI answers</span><span class="y">${cnt("check") + cnt("pending")} for you</span><span class="r">${cnt("failed")} failed</span>`;
      const order = { failed: 0, check: 1, pending: 2, ai: 3, corrected: 4, filled: 5, existing: 6 };
      const list = this.root.querySelector(".list"); const keepOpen = new Set([...list.querySelectorAll("details[open]")].map((d) => d.dataset.k));
      list.innerHTML = all.sort((a, b) => order[a.status] - order[b.status]).map((r) => {
        const k = `${r.frameId}:${r.idx}`;
        const edit = (r.status === "ai" || r.status === "check" || r.status === "failed") ? `<details data-k="${k}" ${keepOpen.has(k) ? "open" : ""}><summary>Edit</summary><textarea>${esc(r.draft || r.value)}</textarea><button data-a="set">Use this</button></details>` : "";
        return `<div class="row ${r.status}" data-f="${r.frameId}" data-i="${r.idx}"><div class="lab" title="Show on page">${esc(r.label)}</div>
          <div class="val">${esc(r.draft || r.value) || "<i>empty</i>"}</div>${r.note ? `<div class="note" aria-live="polite">${esc(r.note)}</div>` : ""}${r.canAsk ? `<button class="ask" data-a="regen" ${r.working ? "disabled" : ""}>${r.working ? "Asking dot…" : "Ask dot"}</button>` : ""}${edit}</div>`;
      }).join("") || "<p class='none'>No form fields found here yet. Open the application form, then press Start (or Fill new fields on the next step).</p>";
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
  header .ver{font-size:10px;opacity:.75;font-weight:400}
  header .x{margin-left:auto;background:transparent;border:0;color:#fff;font-size:15px;cursor:pointer}
  .job{padding:8px 12px;border-bottom:1px solid #f1f5f9;display:flex;flex-direction:column;gap:4px}.job select,.job input{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:5px 6px;font:inherit}
  .job label{display:flex;flex-direction:column;gap:2px;font-weight:600}.job small{color:#64748b}.srch{display:flex;gap:4px}.srch input{flex:1}
  .saveform{display:flex;flex-direction:column;gap:4px;border:1px dashed #c7d2fe;border-radius:10px;padding:6px 8px;background:#f8fafc}.savejob{align-self:flex-start}
  .sum{display:flex;flex-wrap:wrap;gap:4px;padding:6px 12px}.sum span{border-radius:999px;padding:1px 8px;font-size:11px}
  .g{background:#ecfdf5;color:#047857}.b{background:#eff6ff;color:#1d4ed8}.v{background:#f5f3ff;color:#6d28d9}.y{background:#fffbeb;color:#b45309}.r{background:#fef2f2;color:#b91c1c}
  .ask{margin:6px 12px;padding:8px;border:1px solid #c7d2fe;background:#eef2ff;border-radius:8px}.ask p{margin:0 0 6px}.done{margin-top:6px;padding:5px 8px;border-radius:6px;background:#ecfdf5;color:#047857;font-weight:600}button:disabled{opacity:.6;cursor:default}
  .err{padding:0 12px;color:#b91c1c;min-height:0}.err.ok{color:#047857}.err:not(:empty){padding:6px 12px}
  .list{overflow:auto;padding:4px 8px 8px;flex:1}.none{color:#64748b;padding:8px}
  .row{border-left:4px solid #94a3b8;background:#f8fafc;border-radius:8px;padding:6px 8px;margin:6px 0}
  .row.filled{border-color:#10b981}.row.corrected{border-color:#3b82f6}.row.ai{border-color:#8b5cf6;background:#faf5ff}.row.check,.row.pending{border-color:#f59e0b;background:#fffbeb}.row.failed{border-color:#ef4444;background:#fef2f2}
  .lab{font-weight:600;cursor:pointer}.lab:hover{text-decoration:underline}.val{color:#334155;white-space:pre-wrap;word-break:break-word;max-height:120px;overflow:auto}.note{color:#64748b;font-size:11px;margin-top:2px}
  details summary{cursor:pointer;color:#4f46e5;font-size:12px}details textarea{width:100%;box-sizing:border-box;min-height:90px;margin:4px 0;font:inherit;border:1px solid #cbd5e1;border-radius:6px;padding:4px}
  button.ask{color:#4338ca;margin:5px 0 2px}button.ask:disabled{opacity:.6}
  button{font:inherit;border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:5px 8px;cursor:pointer;margin-right:4px}button.primary{background:#4f46e5;color:#fff;border-color:#4f46e5}
  footer{display:flex;gap:4px;padding:8px 12px;border-top:1px solid #f1f5f9}footer button{flex:1;margin:0}.foot{margin:0;padding:0 12px 8px;color:#64748b;font-size:11px}`;
})();
