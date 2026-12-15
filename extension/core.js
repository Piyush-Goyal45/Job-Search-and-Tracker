/* dot Apply Assistant: core form logic (no chrome.* APIs, so it can be tested in a plain page).
   Exposes globalThis.DotCore. Loaded before content.js in every frame. */
(function () {
  if (globalThis.DotCore) return;

  // ---------------- text helpers ----------------
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9+#.'% ]+/g, " ").replace(/\s+/g, " ").trim();
  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").replace(/\s*[*✱]+\s*$/, "").replace(/\(required\)|\brequired\b$/i, "").trim();
  function dedupe(s) {             // LinkedIn legends repeat the text in a visually-hidden span: "Q? Q?" -> "Q?"
    s = clean(s); const h = s.length / 2;
    if (s.length > 6 && s.length % 2 === 0 && s.slice(0, h) === s.slice(h)) return s.slice(0, h).trim();   // "Q?Q?" (spans joined without a space)
    if (s.length > 8 && s.length % 2 === 1 && s.slice(0, Math.floor(h)).trim() === s.slice(Math.ceil(h)).trim()) return s.slice(0, Math.floor(h)).trim();
    const words = s.split(" "); const n = words.length;
    if (n >= 2 && n % 2 === 0 && words.slice(0, n / 2).join(" ") === words.slice(n / 2).join(" ")) return words.slice(0, n / 2).join(" ");
    return s;
  }
  const textOf = (el) => (el ? dedupe((el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ")) : "");
  // Rendered = takes up space and no ancestor hides it. Steps of a multi-page form that aren't shown yet fail this.
  const shown = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.closest("[hidden],[inert]")) return false;
    if (el.type === "file" || el.type === "radio" || el.type === "checkbox") {
      // custom widgets hide the real input; judge by its label/wrapper, so inputs on a hidden step stay untouched
      const holder = (el.id && el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest("label") || el.parentElement;
      return shown(el) || Boolean(holder && shown(holder));
    }
    const cs = getComputedStyle(el);
    return shown(el) && cs.opacity !== "0";
  };

  // ---------------- platform detection ----------------
  function platform(loc = location) {
    const h = loc.hostname, p = loc.pathname;
    if (/linkedin\.com$/.test(h)) return "linkedin";
    if (/naukri\.com$/.test(h)) return "naukri";
    if (/indeed\.com$/.test(h)) return "indeed";
    if (/myworkdayjobs\.com|workday\.com$/.test(h)) return "workday";
    if (/greenhouse\.io$/.test(h)) return "greenhouse";
    if (/lever\.co$/.test(h)) return "lever";
    if (/ashbyhq\.com$/.test(h)) return "ashby";
    if (/smartrecruiters\.com$/.test(h)) return "smartrecruiters";
    if (/workable\.com$/.test(h)) return "workable";
    if (/wellfound\.com$/.test(h)) return "wellfound";
    if (/internshala\.com$/.test(h)) return "internshala";
    if (/foundit\.in$|monsterindia\.com$/.test(h)) return "foundit";
    if (/shine\.com$/.test(h)) return "shine";
    if (/apna\.co$/.test(h)) return "apna";
    if (/hirist\.(tech|com)$/.test(h)) return "hirist";
    if (/(^|\.)zohorecruit\.(com|eu|in|com\.au|ca|jp)$/.test(h)) return "zoho";
    if (/glassdoor\./.test(h)) return "glassdoor";
    if (/icims\.com$/.test(h)) return "icims";
    if (/taleo\.net$/.test(h)) return "taleo";
    if (/successfactors\.|sapsf\./.test(h)) return "successfactors";
    if (/hiring\.cafe$/.test(h) || /\/apply/.test(p)) return "generic";
    return "generic";
  }
  // Where the application form lives (multi-step modals first), so we don't fill search bars or chat boxes elsewhere.
  function formRoot(doc = document) {
    const sel = [".jobs-easy-apply-modal", "[data-test-modal][aria-labelledby*='easy-apply']", ".artdeco-modal.jobs-easy-apply-modal",
      ".chatbot_DrawerContentWrapper", "[class*='chatbot_Drawer']", "#application_form", "#application-form", "form#application", "[data-automation-id='applyFlowPage']",
      ".application-form", "form.application", "#ia-container", "[data-testid='application-form']"];
    for (const s of sel) { const el = doc.querySelector(s); if (el && visible(el)) return el; }
    return doc.body;
  }

  // ---------------- label resolution ----------------
  function byIds(ids, doc) { return ids.split(/\s+/).map((id) => doc.getElementById(id)).filter(Boolean).map(textOf).join(" "); }
  function chatQuestion(el) {      // Naukri chatbot: the question is the newest recruiter message, not text near the input
    const drawer = el.closest?.("[class*='chatbot_Drawer']"); if (!drawer) return "";
    const msgs = [...drawer.querySelectorAll(".botMsg, [class*='botItem'] [class*='msg']")]; return msgs.length ? textOf(msgs[msgs.length - 1]) : "";
  }
  function labelFor(el, doc = document, individualChoice = false) {
    const tries = [];
    const chat = chatQuestion(el); if (chat) return clean(chat).slice(0, 400);
    const rn = el.getRootNode?.(); if (rn && rn !== doc && rn.getElementById) doc = rn;   // inputs inside open shadow roots
    const lb = el.getAttribute("aria-labelledby"); if (lb) tries.push(byIds(lb, doc));
    if (el.id) { try { const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) tries.push(textOf(l)); } catch { /* bad id */ } }
    const wrap = el.closest("label"); if (wrap) tries.push(textOf(wrap).replace(textOf(el), ""));
    if (el.getAttribute("aria-label")) tries.push(el.getAttribute("aria-label"));
    const fs = el.closest("fieldset"); if (!individualChoice && fs && (el.type === "radio" || el.type === "checkbox")) { const lg = fs.querySelector("legend"); if (lg) tries.unshift(textOf(lg)); }
    const auto = el.getAttribute("data-automation-id") || el.closest("[data-automation-id]")?.getAttribute("data-automation-id");
    const first = tries.map(clean).find((t) => t && t.length > 1 && !/^(select|choose|please select|--)/i.test(t));
    if (first) return first.slice(0, 400);
    // nearest heading-like text before the field (custom widgets: Ashby, Workday, Naukri chips)
    let n = el, hops = 0;
    while (n && hops < 5) {
      let sib = n.previousElementSibling, k = 0;
      while (sib && k < 3) {
        const t = clean(textOf(sib));
        if (t && t.length > 1 && t.length < 300 && !sib.querySelector?.("input,select,textarea")) return t;
        sib = sib.previousElementSibling; k++;
      }
      n = n.parentElement; hops++;
    }
    // Zoho custom fields can put a separate label before the wrapper, not on the input.
    const zoho = el.closest("[class*='rec-form-field'],[class*='rec-form-row'],[class*='form-field']");
    const owned = zoho?.querySelector("label,[data-field-label]");
    if (owned && !owned.contains(el)) return clean(textOf(owned)).slice(0, 400);
    if (el.placeholder) return clean(el.placeholder);
    return clean((auto || el.name || el.id || "").replace(/[_\-\[\]]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
  }

  // ---------------- field discovery ----------------
  const PH_RX = /^(select|choose|please select|no selection|[—–-]*\s*make a selection|--|-$|none selected)/i;   // placeholder options
  const SKIP_TYPES = /^(hidden|submit|button|reset|image|search|password)$/i;
  function scan(root = formRoot()) {
    const doc = root.ownerDocument || document;
    const out = []; const radios = new Map(); const seen = new Set();
    const all = [...root.querySelectorAll("input, textarea, select, [contenteditable='true'], [role='combobox'], button[aria-haspopup='listbox']")];
    // open shadow roots (e.g. some ATS web components)
    root.querySelectorAll("*").forEach((h) => { if (h.shadowRoot) all.push(...h.shadowRoot.querySelectorAll("input, textarea, select, [role='combobox']")); });
    for (const el of all) {
      if (seen.has(el) || el.closest("#dot-apply-panel-host")) continue; seen.add(el);
      const tag = el.tagName.toLowerCase(); const type = (el.getAttribute("type") || "").toLowerCase();
      if (tag === "input" && SKIP_TYPES.test(type)) continue;
      if (el.disabled || el.readOnly && type !== "file" && el.getAttribute("role") !== "combobox") continue;
      if (/search|captcha|g-recaptcha|newsletter|coupon/i.test(`${el.name} ${el.id} ${el.className}`) && !/location/i.test(el.name)) continue;
      if (!visible(el)) continue;
      const groupContainer = type === "checkbox" ? el.closest("fieldset,[role=group]") : null;
      const groupName = groupContainer ? clean(byIds(groupContainer.getAttribute("aria-labelledby") || "", doc) ||
        groupContainer.getAttribute("aria-label") || textOf(groupContainer.querySelector(":scope > legend"))) : "";
      const explicitSkillCheckboxes = /^(?:(?:key|technical|primary|core|professional|relevant|additional) )?skills?(?:[ -]?sets?)?$|^tech(?:nology)? stack$/i.test(groupName);
      if (explicitSkillCheckboxes) {
        if (!radios.has(groupContainer)) {
          const group = [...groupContainer.querySelectorAll('input[type=checkbox]')].filter((g) => !g.disabled && visible(g));
          const f = { el: group[0], group, kind: "checkgroup", label: groupName, name: "", required: group.some((g) => g.required),
            options: group.map((g) => labelFor(g, doc, true) || g.value) };
          radios.set(groupContainer, f); out.push(f);
        }
        continue;
      }
      if (type === "radio" || type === "checkbox" && el.name && root.querySelectorAll(`input[type=checkbox][name="${CSS.escape(el.name)}"]`).length > 1) {
        const key = (el.name || labelFor(el, doc)) + "|" + type;
        if (!radios.has(key)) {
          const group = el.name ? [...root.querySelectorAll(`input[type=${type}][name="${CSS.escape(el.name)}"]`)] : [el];
          const fs = el.closest("fieldset,[role=radiogroup],[role=group]");
          let q = fs ? clean((fs.getAttribute("aria-labelledby") ? byIds(fs.getAttribute("aria-labelledby"), doc) : "") || textOf(fs.querySelector("legend,[class*=legend],[class*=label],label:not(:has(input))")) || fs.getAttribute("aria-label") || "") : "";
          if (!q) { const holder = group[0].closest("div,li"); q = labelFor(holder?.parentElement?.querySelector("input") === el ? holder : el, doc); }
          if (chatQuestion(el)) q = chatQuestion(el);
          const options = group.map((g) => { const r = g.getRootNode?.(); const d = r?.querySelector ? r : doc; const l = (g.id && d.querySelector?.(`label[for="${CSS.escape(g.id)}"]`)) || g.closest("label"); return clean(l ? textOf(l) : g.value) || g.value; });
          q = dedupe(q); for (const o of options) if (o && q.endsWith(" " + o)) q = q.slice(0, -o.length - 1).trim();
          const f = { el: group[0], group, kind: type === "radio" ? "radio" : "checkgroup", label: q, name: el.name, required: group.some((g) => g.required), options };
          radios.set(key, f); out.push(f);
        }
        continue;
      }
      let kind = tag === "select" ? "select" : tag === "textarea" ? "textarea" : el.isContentEditable && tag !== "input" ? "contenteditable"
        : type === "file" ? "file" : type === "checkbox" ? "checkbox" : type === "date" ? "date" : type === "number" ? "number"
        : (el.getAttribute("role") === "combobox" || el.getAttribute("aria-autocomplete") === "list" || tag === "button") ? "combobox" : "text";
      const hint = clean(byIds(el.getAttribute("aria-describedby") || "", doc));
      const f = { el, kind, hint, label: labelFor(el, doc), name: el.name || el.id || "", required: el.required || el.getAttribute("aria-required") === "true",
        placeholder: el.placeholder || "", maxLength: el.maxLength >= 0 ? el.maxLength : null,
        autocomplete: el.getAttribute("autocomplete") || "", automation: el.getAttribute("data-automation-id") || "" };
      if (kind === "select") f.options = [...el.options].filter((o) => o.value !== "" || o.text.trim()).map((o) => clean(o.text)).filter((t) => !PH_RX.test(t));
      if (kind === "file") f.accept = el.accept || "";
      if (tag === "select" && el.multiple) f.kind = "multiselect";
      // Some tag widgets expose both an input and its combobox wrapper. Treat them as one control.
      const combo = el.closest("[role=combobox]");
      if (combo && combo !== el && out.some((x) => x.el === combo && /^(skill|current it speciali|industry)/i.test(x.label))) continue;
      out.push(f);
    }
    return out;
  }

  // ---------------- classification ----------------
  // Order matters: specific before generic. Tested against label + name + autocomplete + workday automation id.
  const RULES = [
    ["consent", /\b(i agree|i consent|consent to|privacy (policy|notice)|terms (and|&) conditions|acknowledge|certify that|i confirm that|gdpr|data processing)\b/],
    ["resume", /\b(resume|cv|curriculum vitae)\b(?!.*(link|url))/],
    ["cover_letter_file", /cover ?letter/],
    ["exp_date", /\b(start|end|from|to) ?(date)? ?(month|year)\b|\b(month|year) (started|ended|of (joining|leaving))/],
    ["honorific", /^(salutation|honorific|name prefix|title prefix|courtesy title)$/],
    ["preferred_name", /preferred (first )?name|nick ?name|name you('d| would)? (prefer|like)|prefer(red)? to be (called|addressed)/],
    ["first_name", /\b(first|given|fore) ?name\b|\bfname\b|legalname.*first|first_name|firstname/],
    ["last_name", /\b(last|family|sur) ?name\b|\blname\b|surname|legalname.*last|last_name|lastname/],
    ["middle_name", /middle ?name/],
    ["email", /e[- ]?mail/],
    ["twitter", /twitter|\bx\.com\b|\bx (url|profile|handle)\b|instagram|facebook|dribbble|behance|stack ?overflow|leetcode|kaggle/],
    ["linkedin", /linked ?in/],
    ["github", /git ?hub/],
    ["phone_type", /(phone )?device type|phone type|type of phone/],
    ["phone_code", /(country|dialing|phone) ?code|\bisd\b|country phone/],
    ["phone", /phone|mobile|contact (number|no)|cell|whatsapp/],
    ["portfolio", /portfolio|personal (website|site)|website|blog|other (link|url)|\burls?\b/],
    // yes/no eligibility questions before geography: "require sponsorship to remain in your current location?"
    ["sponsorship", /sponsor/],
    ["work_auth", /authori[sz]ed to work|legally (authori[sz]ed|eligible|allowed)|right to work|work permit|eligible to work/],
    ["relocate", /relocat|willing to (move|shift)|open to (moving|relocation)/],
    ["onsite_ok", /(comfortable|willing|okay|ok|able|happy)( to| with)? (work(ing)? )?(from |at )?(the )?(office|on[- ]?site|hybrid|in person)|work(ing)? from (the )?office|commut/],
    ["expected_ctc", /^(desired |expected )?salary( range| expectations?)?$|desired pay|expected (ctc|salary|compensation|package|pay)|salary expectation|desired (salary|pay|compensation)|compensation expectation|expectation.*(ctc|salary)/],
    ["current_ctc", /current (ctc|salary|compensation|annual|package|pay)|present (ctc|salary)|\bctc\b|last drawn/],
    ["dob", /date of birth|\bdob\b|birth ?date/],
    ["verify_cc", /captcha|type (?:the )?(?:below )?image text|characters? (?:shown|in the image)|verification image/],
    ["specializations", /^(?:(?:current )?(?:it|tech(?:nical)?) |current )speciali[sz]ations?$/],
    ["industries", /^(?:(?:current|previous|preferred|target) )?industr(?:y|ies)(?: (?:type|sector|experience|segment|worked in))?$/],
    ["skills", /^(?:(?:key|technical|primary|core|professional|relevant|additional) )?skills?(?:[ -]?sets?)?$|^tech(?:nology)? stack$/],
    ["pincode", /pin ?code|postal|zip|post ?code/],
    ["country", /\bcountry\b|nationality/],
    ["state", /\bstate\b|province|region/],
    ["city", /\bcity\b|current location|location \(city\)|where are you (currently )?(based|located)|where (do|will) you (plan (on|to) )?(be )?work(ing)? from|^location$|preferred location|\blocation\b/],
    ["address", /address|street/],
    ["college", /college|university|school|institute|institution/],
    ["degree", /\bdegree\b|qualification|education level|highest education|level of education|highest (level of )?qualification/],
    ["major", /major|discipline|field of study|speciali[sz]ation|branch|stream/],
    ["grad_year", /(graduation|passing|pass out|completion) ?(year|date)|year of (graduation|passing)|\bbatch\b/],
    ["cgpa", /cgpa|\bgpa\b|percentage|\bgrade\b|\bmarks\b/],
    ["notice", /notice ?period|^notice$|how soon can you join|joining time|available to join in/],
    ["start_date", /date available|availability date|available (start )?date|start date|earliest (start|join)|date (of|you can) join|available from|joining date|when can you start/],
    ["total_exp", /(total|overall|relevant)? ?(years? of )?(work |professional )?experience( in years)?$|how many years of (total |overall |relevant )?(work |professional )?experience( do you have)?\??$|^experience$|years of experience$|total exp/],
    ["current_company", /current (company|employer|organi[sz]ation)|present (company|employer)|company name|employer name|^company$|most recent employer/],
    ["current_title", /^occupation(?: title)?$|current (job )?(title|designation|role|position)|present designation|^job title$|^title$|designation|^headline$/],
    ["gender", /\bgender\b|\bsex\b/],
    ["pronouns", /pronoun/],
    ["disability", /disab/],
    ["veteran", /veteran|armed forces|military/],
    ["race", /\brace\b|ethnic|hispanic|latino|caste|religion/],
    ["hear_about", /how did you (hear|find|come)|source of (application|hire)|where did you (hear|find|see)|referral source/],
    ["referred_by", /refer(red|ral) (by|name)|employee referral|who referred|referred .*by/],
    ["currently_employed", /currently (employed|working)|are you employed/],
    ["languages", /languages? (known|you speak)|which languages/],
  ];
  // Kinds that make sense for a list of choices (radio, select, custom dropdown). Anything else on a choice widget goes to the AI.
  const CHOICE_KINDS = new Set(["email", "phone_code", "country", "state", "city", "college", "degree", "major", "grad_year", "cgpa", "notice", "start_date", "current_ctc", "expected_ctc",
    "total_exp", "phone_type", "relocate", "work_auth", "sponsorship", "onsite_ok", "gender", "pronouns", "disability", "veteran", "race", "hear_about", "currently_employed", "languages", "exp_date", "consent", "skills", "specializations", "industries", "current_title", "current_company", "pincode", "address", "honorific"]);
  // Long questions ("Are you subject to agreements with your current employer?") must not get a bare profile value like a company name.
  const NOT_FOR_QUESTIONS = new Set(["first_name", "last_name", "middle_name", "current_company", "current_title", "address", "pincode", "dob", "state", "college", "degree", "major", "twitter", "city", "country", "phone", "phone_code"]);
  const RESUME_TERM_RX = /\b(resume|cv|curriculum vitae)\b/;
  const RESUME_LINK_HINT_RX = /\b(link|url|urls|gdrive|google drive|drive link|drive url|shareable link|share link|dropbox|onedrive|one drive)\b/;
  const RESUME_LINK_EXCLUDE_RX = /\b(portfolio|website|personal site|blog|github|git hub|linkedin|linked in|cover ?letter|twitter|behance|dribbble|stack ?overflow|leetcode|project|work sample|video|loom|demo|other link|other url|additional link|additional url|summary|headline|resume text|paste your resume text)\b/;
  const RESUME_LINK_BAD_Q_RX = /^(why|how|describe|explain|tell|have|has|had|did|are|is|were|was)\b/;
  function isResumeLinkText(s) {
    return Boolean(s) && RESUME_TERM_RX.test(s) && RESUME_LINK_HINT_RX.test(s) && !RESUME_LINK_EXCLUDE_RX.test(s) && !RESUME_LINK_BAD_Q_RX.test(s);
  }
  function isResumeLinkField(f, lab, extra) {
    if (f.kind !== "text" && f.kind !== "textarea") return false;
    if (RESUME_LINK_EXCLUDE_RX.test(lab) || RESUME_LINK_BAD_Q_RX.test(lab)) return false;
    if (isResumeLinkText(lab)) return true;
    const hintText = norm(`${f.placeholder || ""} ${f.hint || ""}`);
    if (RESUME_TERM_RX.test(lab) && (f.el?.type === "url" || RESUME_LINK_HINT_RX.test(hintText) || /\bhttps?\b|drive\.google/.test(hintText))) return true;
    if (!lab || /^(url|link|https?|paste|enter|share|provide|add|attach|insert)\b/.test(lab)) {
      if (isResumeLinkText(extra)) return true;
    }
    return false;
  }
  const CHOICE = (k) => k === "radio" || k === "select" || k === "combobox" || k === "checkgroup" || k === "multiselect";
  function classify(f) {
    const lab = norm(f.label); const extra = norm(`${String(f.name || "").replace(/[_\-.]+/g, " ")} ${f.automation || ""}`);
    const ac = f.autocomplete || "";
    if (f.el?.ownerDocument?.location && platform(f.el.ownerDocument.location) === "zoho") {
      const attrs = `${f.name || ""} ${f.el.getAttribute("aria-controls") || ""}`;
      if (/^salutation$/i.test(attrs.trim())) return "honorific";
      if (/063502\b/.test(attrs)) return "city";
      if (/063504\b/.test(attrs)) return "state";
      if (/063506\b|^\s*Country\s*$/i.test(attrs)) return "country";
      if (/169001\b/.test(attrs)) return "pincode";
    }
    if (ac === "honorific-prefix") return "honorific";
    if (/\b(?:address-line[12]|street-address)\b/.test(ac)) return "address";
    if (/\bpostal-code\b/.test(ac)) return "pincode";
    if (/\baddress-level1\b/.test(ac)) return "state";
    if (/\baddress-level2\b/.test(ac)) return "city";
    if (/\bcountry(?:-name)?\b/.test(ac)) return "country";
    if (/given-name/.test(ac)) return "first_name";
    if (/family-name/.test(ac)) return "last_name";
    if (/^email$/.test(ac) || f.el?.type === "email") return "email";
    if (/^tel/.test(ac) || f.el?.type === "tel") return /country/.test(lab + " " + extra) ? "phone_code" : "phone";
    if (f.kind === "file") { const h = `${lab} ${extra}`; return /cover/.test(h) ? "cover_letter_file" : /resume|cv|attach|upload|document/.test(h) || !h.trim() ? "resume" : "file_other"; }
    if (isResumeLinkField(f, lab, extra)) return "resume_link";
    // full name only when the label is just "name"/"full name"
    if (/^(your )?(full |legal |candidate )?name( as per .*)?$/.test(lab) || /^(full_?name|name|candidate_?name)$/i.test(f.name || "")) return "full_name";
    const question = /^(are|do|does|have|has|will|would|is|can|did|were|was|should|could|please|mention|tell|describe|explain|why)\b/.test(lab) || lab.split(" ").length >= 9;
    let k = null;
    for (const [kk, rx] of RULES) if (rx.test(lab)) { k = kk; break; }
    if (!k && !question) for (const [kk, rx] of RULES) if (rx.test(extra)) { k = kk; break; }
    if (!k) return null;
    if (k === "resume" && f.kind !== "file") return null;
    if (k === "state" && /\bcity\b/.test(lab)) k = "city";   // "City, State"
    if (f.kind === "checkbox") return k === "consent" ? k : null;
    if (CHOICE(f.kind) && !CHOICE_KINDS.has(k)) return null;
    const blocked = CHOICE(f.kind) ? ["city", "state", "country", "college", "phone_code", "current_company", "current_title", "industries", "skills", "specializations"].includes(k) : NOT_FOR_QUESTIONS.has(k);
    if (question && blocked && !(k === "city" && /where .*(based|located|live|work(ing)? from)|current (city|location)/.test(lab)) && !(k === "country" && /country of residence|which country/.test(lab))) return null;
    return k;
  }
  const motivation = /^(?:why\b|what (?:interests|motivates|excites|attracts)\b)|\b(?:motivation|interest in (?:this|the|our)|cover letter|message to (?:the )?hiring (?:team|manager))\b/i;
  const isQuestionLike = (f) => f.kind === "textarea" || f.kind === "contenteditable" || /\?$/.test(f.label) || f.label.split(" ").length >= 6 || motivation.test(f.label || "");
  // Keep private facts and protected controls deterministic, even on an explicit request.
  function canAsk(item) {
    const f = item.field;
    if (["file", "password", "date", "checkbox", "multiselect"].includes(f.kind) || f.el?.type === "password") return false;
    if (/\b(captcha|verification|otp|password|one time|consent|agree|acknowledge|privacy policy)\b/i.test(`${f.label} ${f.name}`)) return false;
    if (!f.label || f.label.trim().length < 3 || item.source === "profile" || item.source === "resume") return false;
    if (item.kind && item.source !== "ai") return false;
    return item.status === "ai" || isQuestionLike(f) || f.required;
  }

  // ---------------- profile values ----------------
  function num(s) { const m = String(s ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; }
  function phoneParts(p) {
    const d = String(p ?? "").replace(/[^\d+]/g, "");
    if (d.startsWith("+91")) return { cc: "+91", national: d.slice(3) };
    if (d.length === 12 && d.startsWith("91")) return { cc: "+91", national: d.slice(2) };
    return { cc: "+91", national: d.replace(/^\+/, "").slice(-10) };
  }
  function inr(v) { const n = num(v); return n == null ? "" : n; }
  function lpa(v) { const n = num(v); return n == null ? "" : (n >= 1000 ? +(n / 100000).toFixed(2) : n); }
  function addDays(days) { const d = new Date(Date.now() + days * 864e5); return d.toISOString().slice(0, 10); }
  function noticeDays(p) { const n = num(p.notice_period); return n == null ? 30 : /month/i.test(p.notice_period) ? n * 30 : n; }
  function expYears(p) { return num(p.total_experience) ?? 1; }

  /** The value for a known field kind, or undefined. `f` lets us format for the field (numbers, LPA vs rupees, days vs text). */
  function valueFor(kind, p, f, ctx = {}) {
    const [first, ...rest] = String(p.full_name || "").trim().split(/\s+/);
    const label = norm(f?.label || "");
    const numericField = f && (f.kind === "number" || /\b(in )?(years|yrs|days|lpa|lakhs?|lacs?|inr|rs|numbers? only|numeric)\b/.test(label) || f.el?.inputMode === "numeric");
    switch (kind) {
      case "honorific": return p.honorific;
      case "first_name": return first;
      case "last_name": return rest.join(" ") || "";
      case "middle_name": return "";
      case "preferred_name": return first;
      case "full_name": return p.full_name;
      case "email": return p.email;
      case "phone_code": return "+91";
      case "phone": { const { national } = phoneParts(p.phone); return ctx.hasPhoneCode || (f?.maxLength && f.maxLength <= 10) || /10 ?digit|without (country )?code/.test(label) ? national : `+91 ${national}`; }
      case "linkedin": return p.linkedin;
      case "github": return p.github;
      case "portfolio": return p.portfolio || (/portfolio|personal (website|site)/.test(label) ? p.github : undefined);
      case "resume_link": return p.resume_link || undefined;
      case "twitter": return undefined;
      case "city": return (/location|state/.test(label) && f?.kind !== "combobox") ? p.city : p.city.split(",")[0];
      case "phone_type": return "Mobile";
      case "state": return (p.city.split(",")[1] || "").trim() || undefined;
      case "country": return "India";
      case "college": return p.college;
      case "degree": return p.degree;
      case "major": return /computer science/i.test(p.degree) ? "Computer Science and Engineering" : undefined;
      case "grad_year": return f?.kind === "date" ? p.education_history?.find((r) => r.end_year === p.graduation_year && orgMatches(r.institution, p.college))?.end_date : p.graduation_year;
      case "cgpa": return /percent/.test(label) ? undefined : (String(p.cgpa).split("/")[0] || undefined);
      case "notice": return numericField ? String(noticeDays(p)) : p.notice_period;
      case "start_date": return f?.kind === "date" ? addDays(noticeDays(p)) : p.earliest_joining;
      case "current_ctc": return /lpa|lakh|\blacs?\b/.test(label) ? String(lpa(p.current_ctc)) : numericField ? String(inr(p.current_ctc)) : `₹${Number(inr(p.current_ctc)).toLocaleString("en-IN")} per annum (${lpa(p.current_ctc)} LPA)`;
      case "expected_ctc":
        // A foreign-currency or hourly pay field (remote roles abroad): your remote expectation, never rupees. Empty → left for you.
        if (/\busd\b|\$|\beur\b|€|\bgbp\b|£|per hour|hourly|\/\s*h(ou)?r\b/i.test(String(f?.label || ""))) return p.remote_expected_salary ? (numericField ? String(num(p.remote_expected_salary) ?? "") || undefined : p.remote_expected_salary) : undefined;
        return /lpa|lakh|\blacs?\b/.test(label) ? String(lpa(p.expected_ctc)) : numericField ? String(inr(p.expected_ctc)) : `₹${Number(inr(p.expected_ctc)).toLocaleString("en-IN")} per annum (${lpa(p.expected_ctc)} LPA)`;
      case "total_exp": { const y = expYears(p); return numericField || f?.kind === "number" ? String(/month/.test(label) ? Math.round(y * 12) : y) : `${y} years`; }
      case "current_company": return p.current_company;
      case "current_title": return p.current_title;
      case "relocate": return /^y/i.test(p.relocation) ? "Yes" : "No";
      case "work_auth": return /india/.test(label) || !/(us|usa|united states|uk|canada|europe|eu)\b/.test(label) ? (/authori[sz]ed|citizen|yes/i.test(p.work_authorization) ? "Yes" : "No") : "No";
      case "sponsorship": return /^y/i.test(p.needs_sponsorship) ? "Yes" : "No";
      case "gender": return p.gender;
      case "pronouns": return /^m/i.test(p.gender) ? "He/Him" : undefined;
      case "disability": return /^n/i.test(p.disability) ? "No" : p.disability;
      case "veteran": return "No";
      case "race": return "Prefer not to say";
      case "onsite_ok": return "Yes";
      case "currently_employed": return p.current_company ? "Yes" : "No";
      case "hear_about": return ctx.jobPlatform || ctx.platformName || "LinkedIn";
      case "languages": return "English, Hindi";
      case "skills": return p.skills?.join(", ") || undefined;
      case "industries": return p.industries?.join(", ") || undefined;
      case "specializations": return p.specializations?.join(", ") || undefined;
      default: return undefined;
    }
  }

  // ---------------- option matching ----------------
  const SYN = {
    yes: ["yes", "y", "true", "i am", "i do", "i will", "willing", "agree", "authorized", "authorised"],
    no: ["no", "n", "false", "i am not", "i do not", "i don't", "not required", "not applicable"],
    male: ["male", "man", "m"], female: ["female", "woman", "f"],
    "prefer not to say": ["prefer not", "decline", "don't wish", "do not wish", "not to disclose", "rather not"],
    india: ["india", "in", "ind", "+91", "india (+91)"],
  };
  function matchOption(options, want, kind) {
    if (!options?.length || want == null || want === "") return -1;
    const w = norm(want); const opts = options.map(norm);
    let i = opts.indexOf(w); if (i >= 0) return i;
    if (kind === "exp_date") {
      const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
      const index = months.indexOf(w);
      if (index >= 0) return opts.findIndex((o) => o === w.slice(0, 3) || o === w.slice(0, 3) + ".");
      if (/^\d{1,2}$/.test(w)) return opts.findIndex((o) => /^\d{1,2}$/.test(o) && Number(o) === Number(w));
      return -1;
    }
    if (kind === "honorific") return opts.findIndex((o) => o.replace(/\./g, "") === w.replace(/\./g, ""));
    if (kind === "relocate" && w === "yes") { i = opts.findIndex((o) => /^yes/.test(o) && /relocat/.test(o) && !/assist/.test(o)); if (i >= 0) return i; }
    const syn = Object.entries(SYN).find(([k, v]) => k === w || v.includes(w));
    if (syn) {
      const keys = [syn[0], ...syn[1]];
      i = opts.findIndex((o) => keys.includes(o)); if (i >= 0) return i;
      if (syn[0] === "yes" || syn[0] === "no") {
        const DECL = /prefer|decline|wish to answer|want to answer|not (to )?(say|disclose)|rather not/;
        i = opts.findIndex((o) => new RegExp(`^${syn[0]}\\b`).test(o) && !DECL.test(o)); if (i >= 0) return i;
      }
      i = opts.findIndex((o) => keys.some((k) => k.length > 2 && (o.startsWith(k + " ") || o.startsWith(k + ",") || o === k)));
      if (i >= 0) return i;
      const DECLINE = /prefer|decline|wish to answer|want to answer|not (to )?(say|disclose)|rather not/;
      if (syn[0] === "no") { i = opts.findIndex((o) => /^(no|not)\b/.test(o) && !DECLINE.test(o)); if (i < 0) i = opts.findIndex((o) => /^i (do|am) not|^i don't/.test(o) && !DECLINE.test(o)); if (i >= 0) return i; }
      if (syn[0] === "yes") { i = opts.findIndex((o) => /^yes\b/.test(o) && !DECLINE.test(o)); if (i < 0) i = opts.findIndex((o) => /^i (am|do|will|have)\b(?! not)/.test(o) && !DECLINE.test(o)); if (i >= 0) return i; }
      if (syn[0] === "prefer not to say") { i = opts.findIndex((o) => /prefer|decline|not (to )?(say|disclose|answer)|wish to answer|want to answer|rather not|not declared/.test(o)); if (i >= 0) return i; }
    }
    // numbers: ranges like "1-2 years", "0 - 3 LPA", "30 days", "15-30 days", "1 month"
    const n = num(want);
    if (n != null) {
      const asDays = kind === "notice" ? n : null;
      const scored = opts.map((o, k) => {
        const nums = (o.match(/\d+(\.\d+)?/g) || []).map(Number);
        let lo = nums[0], hi = nums[1] ?? nums[0];
        if (lo == null) { if (kind === "notice" && /immediate|serving/.test(o)) return { k, s: asDays === 0 ? 10 : -1 }; return { k, s: -1 }; }
        if (kind === "notice" && /month/.test(o)) { lo *= 30; hi *= 30; }
        if (kind === "notice" && /week/.test(o)) { lo *= 7; hi *= 7; }
        if (/\+|above|more than|or more/.test(o) && nums.length === 1) hi = Infinity;
        if (/less than|below|under|upto|up to/.test(o) && nums.length === 1) { hi = lo; lo = 0; }
        const v = asDays ?? n;
        return { k, s: v >= lo && v <= hi ? 10 - Math.min(9, (hi - lo) / Math.max(1, v)) : -Math.abs(v - lo) };
      }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
      if (scored.length) return scored[0].k;
    }
    i = opts.findIndex((o) => o && (o.includes(w) || (w.includes(o) && o.length >= 4))); if (i >= 0) return i;
    // degree aliases
    if (kind === "degree") { i = opts.findIndex((o) => /b\.? ?tech|b\.? ?e\b|bachelor/.test(o)); if (i >= 0) return i;
      i = opts.findIndex((o) => /^(graduate|graduation|undergraduate|under graduate|ug)\b/.test(o)); if (i >= 0) return i; }
    if (kind === "major") { i = opts.findIndex((o) => /computer|cse|information tech/.test(o)); if (i >= 0) return i; }
    if (kind === "hear_about") for (const rx of [/job (board|portal|site)/, /online|internet|social/, /^other/, /website|career (site|page)/]) { i = opts.findIndex((o) => rx.test(o)); if (i >= 0) return i; }
    // token overlap
    // token overlap: most of the wanted words must be in the option ("Plan" alone must not match "Where do you plan…" answers)
    const STOP = new Set(["the", "and", "for", "with", "you", "your", "are", "have", "per", "not"]);
    const wt = new Set(w.split(" ").filter((t) => t.length > 2 && !STOP.has(t)));
    let best = -1, bs = 0; opts.forEach((o, k) => { const s = new Set(o.split(" ")); const hit = [...wt].filter((t) => s.has(t)).length; if (hit > bs) { bs = hit; best = k; } });
    return wt.size && bs / wt.size >= 0.6 ? best : -1;
  }

  // ---------------- setting values (React/Angular/Vue safe) ----------------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function nativeSet(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    const own = Object.getOwnPropertyDescriptor(el, "value")?.set;
    if (setter && own !== setter) setter.call(el, value); else el.value = value;
  }
  /** The event sequence of a real mouse click. react-select (Greenhouse), Ashby and Workday open only on pointer/mouse down + focus, not on el.click(). */
  function realClick(el) {
    const o = { bubbles: true, cancelable: true, composed: true, button: 0, view: el.ownerDocument.defaultView };
    const P = el.ownerDocument.defaultView.PointerEvent || MouseEvent;
    el.dispatchEvent(new P("pointerdown", o)); el.dispatchEvent(new MouseEvent("mousedown", o)); el.focus?.();
    el.dispatchEvent(new P("pointerup", o)); el.dispatchEvent(new MouseEvent("mouseup", o)); el.dispatchEvent(new MouseEvent("click", o));
  }
  function fire(el, ...types) { for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true })); }
  async function setText(el, value) {
    el.focus?.();
    nativeSet(el, ""); fire(el, "input");
    nativeSet(el, value);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: value, inputType: "insertText" }));
    fire(el, "change"); el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "End" }));
    el.blur?.(); fire(el, "blur", "focusout");
    await sleep(10);
    return el.value === value || norm(el.value) === norm(value);
  }
  async function setEditable(el, value) {
    el.focus(); const doc = el.ownerDocument;
    const sel = doc.getSelection(); const range = doc.createRange(); range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
    if (!doc.execCommand?.("insertText", false, value)) el.textContent = value;
    fire(el, "input", "change"); el.blur();
    return norm(el.textContent) === norm(value);
  }
  async function setSelect(el, options, want, kind) {
    const real = [...el.options].filter((o) => o.value !== "" || o.text.trim()).filter((o) => !PH_RX.test(o.text.trim()));
    const i = matchOption(real.map((o) => o.text), want, kind); if (i < 0) return false;
    nativeSet(el, real[i].value); fire(el, "input", "change"); el.blur?.();
    return el.value === real[i].value ? real[i].text.trim() : false;
  }
  async function clickChoice(group, options, want, kind) {
    const i = matchOption(options, want, kind); if (i < 0) return false;
    const target = group[i]; if (target.checked) return options[i];
    const lab = target.id ? target.ownerDocument.querySelector(`label[for="${CSS.escape(target.id)}"]`) : target.closest("label");
    (lab && visible(lab) ? lab : target).click();
    await sleep(30);
    if (!target.checked) { target.checked = true; fire(target, "input", "change", "click"); }
    return target.checked ? options[i] : false;
  }
  async function setCheckbox(el, on) { if (el.checked !== on) { (el.closest("label") || el).click(); await sleep(20); if (el.checked !== on) { el.checked = on; fire(el, "change"); } } return el.checked === on; }
  function comboOptions(el) {
    const doc = el.ownerDocument;
    const lbId = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
    const lb = (lbId && doc.getElementById(lbId)) || [...doc.querySelectorAll("[role=listbox]")].filter(visible).pop();
    return lb ? [...lb.querySelectorAll("[role=option]")].filter(visible) : [...doc.querySelectorAll(".select__menu [class*=option], [id*=react-select][id*=option]")].filter(visible);
  }
  async function pickFrom(el, want, kind, rounds) {
    for (let t = 0; t < rounds; t++) {
      await sleep(120);
      const opts = comboOptions(el);
      if (opts.length) {
        const texts = opts.map((o) => textOf(o));
        const i = matchOption(texts, want, kind);
        if (i >= 0) { opts[i].scrollIntoView?.({ block: "nearest" }); realClick(opts[i]); await sleep(80); return texts[i]; }
        if (t >= 3) return null;      // options are showing, none fits
      }
    }
    return null;
  }
  const aliases = [
    ["c++", "cpp", "c plus plus", "c plusplus", "c++ (dsa)", "c++ problem solving", "c++ for dsa"],
    ["c", "c programming", "c programming language", "ansi c", "c language", "c (fundamentals)"],
    ["react", "reactjs", "react.js", "react js"],
    ["node", "nodejs", "node.js", "node js"],
    ["express", "expressjs", "express.js", "express js"],
    ["typescript", "type script"], ["javascript", "java script"],
    ["postgresql", "postgres", "postgre sql"],
    ["html", "html5", "html 5"], ["css", "css3", "css 3"],
    ["tailwind", "tailwindcss", "tailwind css"], ["git hub", "github"],
    ["full stack developer", "full stack development", "full-stack development"],
    ["web & application development", "web and application development"],
    ["rest api", "rest apis", "restful api", "restful apis"],
    ["aws ec2", "amazon ec2", "ec2"], ["ci cd", "ci/cd"],
  ];
  const tagToken = (s) => norm(String(s ?? "").replace(/\s*[×✕✖]\s*$/, "")).replace(/[.]/g, "").replace(/ & /g, " and ");
  function tagMatcher(config) {
    const byAlias = new Map();
    // All entries are plain literal names. No remotely supplied scripts, regexes or selectors.
    for (const group of aliases) {
      const key = tagToken(group[0]);
      group.forEach((a) => byAlias.set(tagToken(a), key));
    }
    for (const line of Array.isArray(config) ? config.slice(0, 100) : []) {
      if (typeof line !== "string" || line.length > 240) continue;
      const tokens = line.split("|").map(tagToken).filter(Boolean);
      if (tokens.length < 2) continue;
      const key = byAlias.get(tokens[0]) || tokens[0];
      for (const token of tokens) if (!byAlias.has(token)) byAlias.set(token, key);
    }
    return (s) => { const key = tagToken(s); return byAlias.get(key) || key; };
  }
  function comboContainer(el) {
    return el.closest("lyte-dropdown,lyte-multiselect,lyte-tag,[data-multiselect],[aria-multiselectable=true],.select__control") || el.closest("[role=combobox]") || el;
  }
  function comboScope(el) {
    const widget = comboContainer(el);
    const ids = [el, widget, ...widget.querySelectorAll("[aria-controls],[aria-owns]")].flatMap((e) =>
      (e.getAttribute("aria-controls") || e.getAttribute("aria-owns") || "").split(/\s+/)).filter(Boolean);
    const roots = [widget, ...ids.map((id) => el.ownerDocument.getElementById(id)).filter(Boolean)];
    const open = [...el.ownerDocument.querySelectorAll("lyte-drop-box,lyte-dropdown-box,[role=listbox]")].filter(visible);
    // Zoho may render its dropdown in a portal. Only consider an unassociated list when exactly one is open.
    if (open.length === 1) roots.push(open[0]);
    return { widget, roots };
  }
  function tagOptions(el) {
    const { roots } = comboScope(el);
    return [...new Set(roots.flatMap((r) => [...r.querySelectorAll("lyte-drop-item,[role=option],.select__option")]))].filter(visible);
  }
  function selectedTags(el, keyOf) {
    const { widget } = comboScope(el);
    const chips = widget.querySelectorAll("lyte-drop-button ul.lyteMultipleSelect > li:not(.lyteMultiselectInput),lyte-drop-button .lyteDropdownLabel,lyte-tag-item,.lyteDropdownSelected,.lyteMultiSelectLabel,.lyteTagLabel,[data-selected-tag],.select__multi-value__label");
    const values = [...chips].map((c) => clean(c.getAttribute("data-selected-tag") || textOf(c)).replace(/\s*[×✕✖]$/, "").trim()).filter(Boolean);
    // Lyte can mark a highlighted menu option aria-selected without committing a chip.
    for (const option of widget.matches("lyte-dropdown,lyte-multiselect,lyte-tag") ? [] : tagOptions(el)) {
      if (option.getAttribute("aria-selected") === "true" || option.classList.contains("lyteDropdownSelection")) values.push(textOf(option));
    }
    return [...new Map(values.map((text) => [keyOf(text), text])).values()];
  }
  async function addListValues(f, desired, kind, configuredAliases) {
    const keyOf = tagMatcher(kind === "skills" ? configuredAliases : []);
    const cleanList = [...new Map(desired.map((text) => [keyOf(text), text])).values()].filter(Boolean);
    const opts = f.kind === "select" || f.kind === "multiselect" ? [...f.el.options].map((o) => ({ el: o, text: o.text, selected: o.selected }))
      : f.kind === "radio" || f.kind === "checkgroup" ? f.group.map((el, i) => ({ el, text: f.options[i], selected: el.checked })) : null;
    if (opts) {
      const multi = f.kind === "multiselect" || f.kind === "checkgroup";
      if (!multi && opts.some((o) => o.selected && !PH_RX.test(o.text) && o.el.value !== "")) return opts.find((o) => o.selected).text;
      const selectedKeys = new Set(opts.filter((o) => o.selected && !PH_RX.test(o.text) && o.el.value !== "").map((o) => keyOf(o.text)));
      const maxAttr = f.el.getAttribute("data-max-selections");
      const max = maxAttr && /^\d+$/.test(maxAttr) ? Number(maxAttr) : Infinity;
      for (const want of cleanList) {
        const key = keyOf(want);
        if (selectedKeys.size >= max) break;
        if (selectedKeys.has(key)) continue;
        const hit = opts.find((o) => keyOf(o.text) === key && !o.el.disabled);
        if (!hit) continue;
        if (f.kind === "radio" || f.kind === "checkgroup") {
          if (!await setCheckbox(hit.el, true)) break;
        } else {
          hit.el.selected = true; fire(f.el, "input", "change");
          if (!hit.el.selected) break;
        }
        selectedKeys.add(key);
        if (!multi) break;
      }
      return opts.filter((o) => (o.el.selected ?? o.el.checked) && !PH_RX.test(o.text)).map((o) => o.text).join(", ") || false;
    }
    if (f.kind !== "combobox") return false;
    const el = f.el;
    const { widget } = comboScope(el);
    const openButton = widget.querySelector("lyte-drop-button") || widget.querySelector("[role=combobox][aria-controls],[aria-haspopup=listbox]") || el;
    const input = el.tagName === "INPUT" ? el : [...widget.querySelectorAll("input:not([type=hidden])")].find(visible);
    const old = selectedTags(el, keyOf);
    const choices = new Map(old.map((text) => [keyOf(text), text]));
    const declaredMulti = widget.matches("lyte-multiselect,lyte-tag,[aria-multiselectable=true],[data-multiselect],[lt-prop-type=multiple],[lt-prop-type=multisearch]") ||
      /multiple|multiselect/.test(String(widget.className).toLowerCase()) ||
      widget.querySelector("[aria-multiselectable=true]") || old.length > 0;
    if (!declaredMulti && old.length) return old.join(", ");
    const maxAttr = widget.getAttribute("data-max-selections") || widget.getAttribute("lt-prop-max-count");
    const max = maxAttr && /^\d+$/.test(maxAttr) ? Number(maxAttr) : Infinity;
    const wanted = new Map(cleanList.map((text) => [keyOf(text), text]));
    const search = (value) => { nativeSet(input, value); fire(input, "input"); input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: value.at(-1) || "Backspace" })); };
    const open = async () => { if (!tagOptions(el).length) { realClick(openButton); await sleep(110); } };
    await open();
    // Zoho's multisearch widget renders its catalogue in the open menu. Scan it once for all exact equivalents.
    const initialOptions = tagOptions(el);
    const fullMenu = widget.matches("lyte-dropdown[lt-prop-type=multisearch]") && initialOptions.length >= 20;
    const offered = new Set(initialOptions.map((option) => keyOf(textOf(option))));
    for (const [key, want] of wanted) {
      if (choices.size >= max || !visible(el)) break;
      if (choices.has(key) || (fullMenu && !offered.has(key))) continue;
      await open();
      let hit = tagOptions(el).find((o) => keyOf(textOf(o)) === key && o.getAttribute("aria-disabled") !== "true");
      let typed = "";
      if (!hit && !fullMenu && input && visible(input) && !input.disabled && !input.readOnly) {
        if (input.value) break; // never overwrite a person's search
        typed = want;
        search(typed); await sleep(200);
        hit = tagOptions(el).find((o) => keyOf(textOf(o)) === key && o.getAttribute("aria-disabled") !== "true");
      }
      if (!hit) {
        if (typed && input.value === typed) { search(""); await sleep(65); }
        continue;
      }
      realClick(hit); await sleep(110);
      const selected = selectedTags(el, keyOf);
      if (typed && input.value === typed) search("");
      if (!declaredMulti) {
        const val = selected.find((value) => keyOf(value) === key) ||
          (keyOf(input?.value || "") === key && (!typed || input?.value !== typed) ? input.value : "");
        return val || false;
      }
      // A rejected addition may be the site's cap. Do not report or retry selections that don't become chips.
      if (!selected.some((x) => keyOf(x) === key)) break;
      selected.forEach((text) => choices.set(keyOf(text), text));
    }
    (input || el).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    return [...choices.values()].join(", ") || false;
  }
  /** Custom dropdowns: Greenhouse react-select, Workday button listboxes, LinkedIn/Lever typeaheads, Ashby comboboxes.
      Open it and pick from the full list first; only type to filter when nothing fits (long or search-as-you-type lists). */
  async function setCombo(el, want, kind) {
    const isButton = el.tagName === "BUTTON";
    const before = el.value;
    const lyteButton = el.closest("lyte-dropdown")?.querySelector("lyte-drop-button");
    realClick(lyteButton || el);
    let got = await pickFrom(el, want, kind, 6);
    if (got == null && !isButton) {
      const typed = /^(yes|no)$/i.test(String(want)) || kind === "race" || kind === "veteran" || kind === "disability" ? "" : String(want).split(",")[0];
      if (typed) {
        nativeSet(el, typed); el.dispatchEvent(new InputEvent("input", { bubbles: true, data: typed, inputType: "insertText" })); el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowDown" }));
        got = await pickFrom(el, want, kind, 20);
      }
    }
    if (got != null) return got;
    el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    if (!isButton && el.value !== before) { nativeSet(el, before || ""); el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" })); }   // don't leave our search text behind
    el.blur?.();
    return false;
  }
  /** Type like a person, one key at a time: some typeaheads (Lever location) only search on per-key keyup events. */
  async function typeKeys(el, text) {
    el.focus?.(); nativeSet(el, ""); fire(el, "input");
    let v = "";
    for (const ch of String(text)) {
      const code = ch.toUpperCase().charCodeAt(0); const o = { bubbles: true, cancelable: true, key: ch, keyCode: code, which: code };
      el.dispatchEvent(new KeyboardEvent("keydown", o)); el.dispatchEvent(new KeyboardEvent("keypress", o));
      v += ch; nativeSet(el, v); el.dispatchEvent(new InputEvent("input", { bubbles: true, data: ch, inputType: "insertText" }));
      el.dispatchEvent(new KeyboardEvent("keyup", o)); await sleep(25);
    }
  }
  const SUGGEST = "[role=option], .dropdown-location, [class*=dropdown] [class*=result] > *, [class*=suggest] li, [class*=suggestion], [class*=autocomplete] li, .pac-item";
  /** Free-text field with a suggestion list (Lever location, Google Places): type, then pick the matching suggestion near the field. */
  async function typeahead(el, want, kind) {
    await typeKeys(el, String(want).split(",")[0].trim());
    let scope = el.parentElement; for (let i = 0; i < 4 && scope?.parentElement; i++) scope = scope.parentElement;
    for (let t = 0; t < 25; t++) {
      await sleep(150);
      const near = [...(scope || el.ownerDocument).querySelectorAll(SUGGEST)].filter(visible);
      const opts = near.length ? near : comboOptions(el);
      if (opts.length) {
        const texts = opts.map(textOf); const i = matchOption(texts, want, kind);
        if (i >= 0) { realClick(opts[i]); await sleep(150); fire(el, "change"); return el.value || texts[i]; }
        if (t > 12) break;
      }
    }
    return false;
  }
  /** Read a custom dropdown's choices without choosing (so the AI can pick one): open, read role=option, close. */
  async function peekOptions(el) {
    const doc = el.ownerDocument; const before = new Set([...doc.querySelectorAll("[role=listbox]")].filter(visible));
    realClick(el); let texts = [];
    for (let t = 0; t < 10 && !texts.length; t++) {
      await sleep(100);
      const lbId = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
      const lb = (lbId && doc.getElementById(lbId)) || [...doc.querySelectorAll("[role=listbox]")].filter((x) => visible(x) && !before.has(x)).pop();
      if (lb) texts = [...lb.querySelectorAll("[role=option]")].map(textOf).filter(Boolean);
    }
    el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    await sleep(60);
    const lbId = el.getAttribute("aria-controls"); const still = lbId && doc.getElementById(lbId);
    if (still && visible(still) && el.tagName === "BUTTON") realClick(el);
    el.blur?.();
    return texts.slice(0, 60);
  }
  async function setFile(el, file) {
    const dt = new DataTransfer(); dt.items.add(file);
    el.files = dt.files; fire(el, "input", "change");
    await sleep(50);
    return el.files?.length === 1 && el.files[0].name === file.name;
  }

  // ---------------- planning a fill ----------------
  const PLACEHOLDER = /^(select|choose|please select|no selection|make a selection|— make|-+|—+|none selected|\s*)$/i;
  function selectedText(el) { const o = el.options[el.selectedIndex]; if (!o || o.value === "" || PLACEHOLDER.test(o.text.trim()) || /^(select|choose|please select|— make)/i.test(o.text.trim())) return ""; return o.text.trim(); }
  const EDUC_FIELDS = new Set(["college", "degree", "major", "grad_year", "cgpa", "exp_date"]);
  const WORK_FIELDS = new Set(["current_company", "current_title", "industries", "exp_date", "city", "state"]);
  const ADDR_FIELDS = new Set(["address", "city", "state", "country", "pincode"]);
  const LIST_FIELDS = new Set(["skills", "specializations", "industries"]);
  function inferredLevel(text) {
    const t = norm(text);
    if (/\b(class|grade|standard) (xii|12|12th)\b|higher secondary|senior secondary|intermediate|\bhsc\b|\b12th\b/.test(t)) return "higher-secondary";
    if (/\b(class|grade|standard) (x|10|10th)\b|\b10th\b|matriculation|\bssc\b|\bsecondary school\b/.test(t)) return "secondary";
    if (/b[. ]?tech|bachelor|undergraduate|\bdegree program\b|university|college/.test(t)) return "university";
    return "";
  }
  function visibleValue(f) {
    if (f.kind === "select") return selectedText(f.el);
    if (f.kind === "checkbox") return f.el.checked;
    if (f.kind === "radio" || f.kind === "checkgroup") return f.group.some((g) => g.checked);
    if (f.kind === "contenteditable") return textOf(f.el);
    return f.el.value;
  }
  function rowIdentity(f) {
    const match = String(f.name || "").match(/^(\d{10,})_(\d+)$/);
    if (match) {
      const section = /^(?:4607900000002041(?:49|51|53|57))$/.test(match[1]) ? "education"
        : /^(?:4607900000002042(?:23|25|27|31))$/.test(match[1]) ? "employment" : "";
      if (section) return { section, key: `zoho:${section}:${match[2]}` };
    }
    const el = f.el?.closest("[data-education-row],[data-employment-row],[data-work-history-row],[data-repeatable-section],fieldset");
    if (!el) return null;
    const desc = norm(`${el.getAttribute("aria-label") || ""} ${el.getAttribute("data-repeatable-section") || ""} ${textOf(el.querySelector(":scope > legend"))}`);
    const section = el.matches("[data-education-row]") || /\beducation\b|school|university|academic/.test(desc) ? "education"
      : el.matches("[data-employment-row],[data-work-history-row]") || /work history|employment|previous employer|experience/.test(desc) ? "employment" : "";
    return section ? { section, key: el, desc } : null;
  }
  function historyKey(f, kind, section) {
    const label = norm(f.kind === "checkbox" && f.el ? labelFor(f.el, f.el.ownerDocument, true) : f.label);
    if (section === "education") {
      if (/currently pursuing/.test(label)) return "current";
      if (/start (?:month|year)|from (?:month|year)|^from$|^start date$/.test(label)) return "start_month";
      if (/^end year$|end date|^to$/.test(label)) return "end_year";
      return EDUC_FIELDS.has(kind) ? ({ college: "institution", degree: "qualification", major: "field", grad_year: "end_year", cgpa: "grade" })[kind] : undefined;
    }
    if (/^summary$|(?:role|job) (description|responsibilities)/.test(label)) return "summary";
    if (/i currently work here|current position/.test(label)) return "current";
    if (/start (?:month|year)|from (?:month|year)|^from$|^start date$/.test(label)) return "start_month";
    if (/end (?:month|year)|to (?:month|year)|^to$|^end date$/.test(label)) return "end_month";
    return WORK_FIELDS.has(kind) ? ({ current_company: "company", current_title: "title", industries: "industry", city: "location" })[kind] : undefined;
  }
  const orgNorm = (value) => norm(value).replace(/\./g, "").replace(/\b(private|pvt|limited|ltd|inc|llc)\b/g, "").replace(/\s+/g, " ").trim();
  const orgMatches = (a, b) => {
    const aa = orgNorm(a), bb = orgNorm(b);
    return Boolean(aa && bb && (aa === bb || (aa.length >= 5 && bb.startsWith(aa + " ")) || (bb.length >= 5 && aa.startsWith(bb + " "))));
  };
  function historyAssignments(fields, kinds, profile) {
    const rows = new Map();
    const result = new Map();
    for (const f of fields) {
      const id = rowIdentity(f);
      if (!id) continue;
      if (!rows.has(id.key)) rows.set(id.key, { ...id, fields: [] });
      rows.get(id.key).fields.push(f);
    }
    for (const section of ["education", "employment"]) {
      const education = section === "education";
      const org = education ? "institution" : "company";
      const title = education ? "qualification" : "title";
      const rowsOfType = [...rows.values()].filter((r) => r.section === section && r.fields.some((f) => historyKey(f, kinds.get(f), section) === org));
      const source = education ? profile.education_history : profile.employment_history;
      const fallback = education ? { institution: profile.college, qualification: profile.degree, end_year: profile.graduation_year, grade: profile.cgpa }
        : { company: profile.current_company, title: profile.current_title, current: true };
      const seen = new Set();
      const records = (source?.length ? source : [fallback]).filter((r) => {
        const key = `${orgNorm(r[org])}|${norm(r[title])}|${r.start_month || ""}|${r.end_year || r.end_month || ""}`;
        if (education && /\bnptel\b/i.test(`${r.institution || ""} ${r.qualification || ""}`)) return false;
        if (!r[org] || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const used = new Set();
      const deferred = [];
      for (const row of rowsOfType) {
        row.prefill = {};
        for (const f of row.fields) {
          const key = historyKey(f, kinds.get(f), section), val = visibleValue(f);
          if (key && val) row.prefill[key] = val;
        }
        const anchor = row.prefill[org], role = row.prefill[title];
        row.level = education ? inferredLevel(`${row.desc || ""} ${role || ""}`) : "";
        if (!anchor && !role && !row.prefill.current && !row.prefill.end_year) continue;
        if (education && /\bnptel\b/i.test(`${anchor || ""} ${role || ""}`)) {
          row.blocked = true; row.certification = true; continue;
        }
        const candidates = records.filter((r) =>
          (!anchor || orgMatches(anchor, r[org])) &&
          (!row.prefill.current || (!education && r.current)) &&
          (!education || !/^\d{4}$/.test(String(row.prefill.end_year || "")) || String(row.prefill.end_year) === r.end_year) &&
          (!role || norm(role) === norm(r[title]) || (education && row.level && inferredLevel(r[title]) === row.level)));
        deferred.push({ row, candidates, anchor });
      }
      // Reserve the rows with explicit degree, year or employer evidence before ambiguous matches.
      for (const { row, candidates } of deferred.filter(({ candidates }) => candidates.length === 1)) {
        if (!used.has(candidates[0])) { row.record = candidates[0]; used.add(row.record); }
        else row.blocked = true;
      }
      for (const { row, candidates, anchor } of deferred.filter(({ candidates }) => candidates.length !== 1)) {
        const remaining = candidates.filter((record) => !used.has(record));
        if (remaining.length === 1) { row.record = remaining[0]; used.add(row.record); }
        else {
          row.blocked = true;
          const reserved = candidates.length ? candidates : anchor ? records.filter((r) => orgMatches(anchor, r[org])) : [];
          reserved.forEach((r) => used.add(r));
        }
      }
      for (const row of rowsOfType) {
        if (!row.record && !row.blocked) {
          const remaining = records.filter((r) => !used.has(r) && (!row.level || inferredLevel(r[title]) === row.level));
          // Repeated rows in one list are filled most-recent-first. Labelled levels still constrain the choice.
          row.record = remaining[0];
          if (row.record) used.add(row.record);
        }
        for (const f of row.fields) {
          const kind = kinds.get(f), key = historyKey(f, kind, section);
          let value = key && row.record?.[key];
          const dateLabel = norm(f.label);
          if (education && f.kind === "date" && key === "start_month") value = row.record?.start_date;
          if (education && f.kind === "date" && key === "end_year") value = row.record?.end_date;
          const datePart = /\bmonth\b/.test(dateLabel) ? "month" : /\byear\b/.test(dateLabel) ? "year" : "";
          if (typeof value === "string" && /^(start|end)_month$/.test(key) && /^\d{4}-\d{2}$/.test(value)) {
            if (datePart === "year") value = value.slice(0, 4);
            if (datePart === "month") {
              const month = Number(value.slice(5, 7));
              const monthName = new Date(Date.UTC(2000, month - 1, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" });
              value = f.options?.some((o) => /^\d{1,2}$/.test(o)) ? String(month) : monthName;
            }
          }
          // Generic "To" combo boxes still require review because they may take a month, year or full date.
          const usable = value !== undefined && value !== "" && (typeof value !== "boolean" || value) &&
            (!/month|year/.test(key) || !CHOICE(f.kind) || Boolean(datePart) || kind === "grad_year") &&
            !(f.kind === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(value)));
          result.set(f, { usable, value, date: /month|year/.test(key), note: row.certification ? "Check: NPTEL is a certification. If the site imported it here, remove that row or add an education row." : row.blocked ? "Check this history row. The prefilled details are ambiguous or duplicated." : row.record ? "No verified value for this field" : "No unused profile entry for this row" });
        }
      }
    }
    return result;
  }
  function addressScope(f) {
    const scope = f.el?.closest("[data-address-type],fieldset,[role=group]");
    const role = f.el?.closest("lyte-dropdown");
    const desc = norm([f.label, f.name, role?.getAttribute("data-address-type"), scope?.getAttribute("data-address-type"), scope?.getAttribute("aria-label"), textOf(scope?.querySelector(":scope > legend"))].join(" "));
    if (/permanent|home address|homeaddress/.test(desc)) return "permanent_address";
    if (/current|present|mailing|residential|correspondence/.test(desc)) return "current_address";
    return "";
  }
  function addressValue(f, kind, profile) {
    const scope = addressScope(f);
    const addrAttrs = `${f.name || ""} ${f.autocomplete || ""} ${f.el?.getAttribute("aria-controls") || ""}`;
    const addressGroup = f.el?.closest("[data-address-type],fieldset,[role=group]");
    const groupName = norm(`${addressGroup?.getAttribute("aria-label") || ""} ${textOf(addressGroup?.querySelector(":scope > legend"))}`);
    const genericAddress = /\baddress\b/.test(groupName) || kind === "address" || kind === "pincode" || /06350[246]\b|169001\b|address-level|street-address|postal-code/.test(addrAttrs)
      || Boolean(f.el?.closest("[data-address-type],fieldset,[role=group]")?.querySelector('input[autocomplete^="address-"],input[autocomplete="postal-code"]'));
    const selected = scope || (genericAddress && profile.unlabeled_address === "permanent" ? "permanent_address" : "current_address");
    const place = profile[selected] || {};
    const label = norm(`${f.label} ${f.autocomplete || ""}`);
    if (kind === "address") {
      if (/line ?2|address2|address line2/.test(label)) return place.line2;
      if (/street address/.test(label) && f.kind === "textarea") return [place.line1, place.line2].filter(Boolean).join("\n");
      return place.line1;
    }
    if (kind === "pincode") return place.postal_code;
    if (scope || place[kind]) {
      if (place[kind]) return place[kind];
      // The legacy city is only a current-location fallback, never a home address.
      if (selected === "permanent_address") return undefined;
    }
    return valueFor(kind, profile, f);
  }
  function listValues(kind, f, profile) {
    if (kind === "industries" && /^current\b/i.test(f.label)) {
      const role = profile.employment_history?.find((r) => r.current);
      return role?.industry ? [role.industry] : [];
    }
    return profile[kind] || [];
  }
  /** Decide what each field gets. Returns [{field, kind, value, source, status}] without touching the page. */
  function plan(fields, profile, ctx = {}) {
    const hasPhoneCode = fields.some((f) => classify(f) === "phone_code");
    const items = [];
    const kinds = new Map(fields.map((f) => [f, classify(f)]));
    const history = historyAssignments(fields, kinds, profile);
    const genericSlots = new Set();
    for (const f of fields) {
      const kind = kinds.get(f);
      const it = { field: f, kind, value: undefined, source: null, status: "skip" };
      const current = f.kind === "select" ? selectedText(f.el) : f.kind === "checkbox" ? f.el.checked : f.kind === "radio" || f.kind === "checkgroup" ? f.group.some((g) => g.checked) : f.kind === "file" ? f.el.files?.length > 0 : f.kind === "contenteditable" ? textOf(f.el) : f.el.value;
      it.current = current;
      if (kind === "verify_cc" || /captcha|verification code|one time password/.test(norm(`${f.label} ${f.name}`))) {
        it.status = "check"; it.note = "Verification is left for you"; items.push(it); continue;
      }
      if (history.has(f)) {
        const decision = history.get(f);
        if (current) { it.status = decision.note.startsWith("Check: NPTEL") ? "check" : "ok-existing"; it.note = decision.note.startsWith("Check") ? decision.note : "Kept the existing history value"; }
        else if (decision.usable) { it.status = "fill"; it.source = "profile"; it.value = decision.value; if (decision.date) it.kind = "exp_date"; }
        else { it.status = "check"; it.note = decision.note; }
        items.push(it); continue;
      }
      if (LIST_FIELDS.has(kind) && f.kind !== "textarea" && (CHOICE(f.kind) || f.kind === "multiselect")) {
        const want = listValues(kind, f, profile);
        if (want.length) { it.status = "fill"; it.source = "profile"; it.value = want; it.aliases = profile.skill_aliases; }
        else { it.status = "check"; it.note = "No verified entries in Settings"; }
        items.push(it); continue;
      }
      if (kind === "college" && /school|institute|institution/.test(norm(f.label)) && !/college|university/.test(norm(f.label))) {
        const level = inferredLevel(f.label);
        const school = level && profile.education_history?.find((r) => inferredLevel(r.qualification) === level);
        if (school && !current) { it.status = "fill"; it.source = "profile"; it.value = school.institution; }
        else { it.status = current ? "ok-existing" : "check"; it.note = current ? "Kept the existing school" : "Which education entry belongs here?"; }
        items.push(it); continue;
      }
      if (["college", "degree", "current_company", "current_title"].includes(kind) && !/\b(current|most recent|present|highest)\b/.test(norm(f.label))) {
        if (genericSlots.has(kind)) { it.status = current ? "ok-existing" : "check"; it.note = "Repeated field without a clear history row"; items.push(it); continue; }
        genericSlots.add(kind);
      }
      if (/^(from|to|start date|end date)$/.test(norm(f.label)) && CHOICE(f.kind) && f.el?.ownerDocument?.location && platform(f.el.ownerDocument.location) === "zoho") {
        it.status = current ? "ok-existing" : "check"; it.note = "Verify which history row this date belongs to"; items.push(it); continue;
      }
      if (kind === "consent") { it.status = "check"; it.note = "Tick this yourself after reading it"; items.push(it); continue; }
      if (kind === "resume") { it.source = "resume"; it.status = "pending"; items.push(it); continue; }
      if (kind === "cover_letter_file" || kind === "file_other") { it.status = "check"; it.note = "Optional upload left for you"; items.push(it); continue; }
      if (kind === "exp_date") { it.status = "check"; it.note = "Work-history date: fill from your resume"; items.push(it); continue; }
      if (kind === "twitter") { it.status = "skip"; items.push(it); continue; }
      if (kind === "dob" || kind === "referred_by" || (kind === "honorific" && !profile.honorific)) { it.status = "check"; it.note = "Not in your profile"; items.push(it); continue; }
      if (kind === "resume_link" && !profile.resume_link) { it.status = current ? "ok-existing" : "check"; it.note = "Add your original resume link in Settings"; items.push(it); continue; }
      if (kind === "expected_ctc" && profile.expected_ctc_only_when_asked === false) { /* still fill when a field explicitly asks */ }
      const v = ADDR_FIELDS.has(kind) ? addressValue(f, kind, profile)
        : kind ? valueFor(kind, profile, f, { ...ctx, hasPhoneCode }) : undefined;
      if (ADDR_FIELDS.has(kind) && !v && (kind === "pincode" || kind === "address" || addressScope(f))) {
        it.status = "check"; it.note = current ? "Existing address kept. No verified value in Settings to compare." : "No verified value for this address in Settings"; items.push(it); continue;
      }
      if (v !== undefined && v !== null && v !== "") {
        it.value = v; it.source = "profile";
        if (current && (f.kind === "radio" || f.kind === "checkgroup")) {
          // a choice is already made (by you or the site): never flip it; flag it if it disagrees with your profile
          const chosen = f.group.findIndex((g) => g.checked);
          const same = matchOption(f.options, v, kind) === chosen;
          it.status = same ? "ok-existing" : "check"; it.shown = f.options[chosen];
          if (!same) it.note = `Already chosen: “${f.options[chosen]}”. Your profile says “${v}”`;
          items.push(it); continue;
        }
        if (current && f.kind !== "radio" && f.kind !== "checkgroup") {
          const same = kind === "phone" ? phoneParts(current).national === phoneParts(v).national
            : /linkedin|github|portfolio|resume_link/.test(kind) ? norm(String(current).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")) === norm(String(v).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))
            : f.kind === "select" ? matchOption(f.options, v, kind) === f.options.findIndex((o) => norm(o) === norm(current)) || norm(current) === norm(v)
            : norm(current) === norm(v) || norm(current).includes(norm(v));
          it.status = same ? "ok-existing" : "correct";
        } else it.status = "fill";
        items.push(it); continue;
      }
      // unknown or questions -> AI (only if it looks like a real question or is required)
      if (f.kind === "file" || f.kind === "checkbox") { it.status = f.required ? "check" : "skip"; items.push(it); continue; }
      if (current) { it.status = "ok-existing"; if (f.kind === "radio" || f.kind === "checkgroup") it.shown = f.options[f.group.findIndex((g) => g.checked)]; items.push(it); continue; }
      if (isQuestionLike(f) || f.required || f.kind === "select" || f.kind === "radio" || f.kind === "combobox") {
        if (!f.label || f.label.length < 3) { it.status = "check"; it.note = "No label found"; items.push(it); continue; }
        it.status = "ai"; it.source = "ai"; items.push(it); continue;
      }
      items.push(it);
    }
    return items;
  }

  /** Apply one planned value to the page. Returns the shown value or false. */
  async function apply(it, value = it.value) {
    const f = it.field; const k = it.kind;
    try {
      if (Array.isArray(value) && LIST_FIELDS.has(k)) return await addListValues(f, value, k, it.aliases);
      if (f.kind === "select") return await setSelect(f.el, f.options, value, k);
      if (f.kind === "radio") return await clickChoice(f.group, f.options, value, k);
      if (f.kind === "checkgroup") { const ok = await clickChoice(f.group, f.options, value, k); return ok; }
      if (f.kind === "checkbox") return await setCheckbox(f.el, /^(yes|true|1|on)$/i.test(String(value))) ? String(value) : false;
      if (f.kind === "combobox") {
        const r = await setCombo(f.el, value, k); if (r) return r;
        // free-text typeaheads (Lever location, LinkedIn city) accept typed text when no suggestion fits; keep it only if the page keeps it
        if (f.el.tagName === "INPUT" && /^(city|state|college|current_company|current_title|major)$/.test(k || "")) {
          const t = await typeahead(f.el, value, k); if (t) return t;
          await setText(f.el, String(value)); await sleep(150);
          if (norm(f.el.value) === norm(value)) { it.soft = "Typed in; pick a suggestion from the list if the site asks"; return String(value); }
          nativeSet(f.el, ""); fire(f.el, "input");
        }
        return false;
      }
      if (f.kind === "contenteditable") return (await setEditable(f.el, String(value))) ? String(value) : false;
      if (f.kind === "date") { const v = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : String(value); return (await setText(f.el, v)) ? v : false; }
      // text-like: typeahead inputs (LinkedIn city) behave like comboboxes
      let v = String(value);
      if ((f.kind === "number" || f.el.type === "number") && !/^-?\d+(\.\d+)?$/.test(v)) { const n = num(v); if (n == null) return false; v = String(n); }
      if (Number.isInteger(f.maxLength) && v.length > f.maxLength) v = v.slice(0, f.maxLength);
      if (await setText(f.el, v)) return v;
      // the page wiped free text it didn't like: a location/college field that wants a suggestion picked
      if (!f.el.value && /^(city|state|college|current_company|major)$/.test(k || "")) { const t = await typeahead(f.el, v, k); if (t) return t; }
      // the page reformatted what we typed (intl phone widgets: "98765 43210"; number masks: "600,000"): same digits = success
      const digits = (x) => String(x ?? "").replace(/\D/g, "");
      const got = digits(f.el.value);
      const numericLike = /^[\d\s+().,\-]+$/.test(v);
      if (got && ((numericLike && got === digits(v)) || (k === "phone" && got.length >= 10 && digits(v).endsWith(got)))) return f.el.value;
      // number-only field but we sent words ("₹6,00,000 per annum"): retry with the bare number
      if (/ctc|total_exp|notice/.test(k || "") && num(v) != null) { const n = String(num(v)); await setText(f.el, n); if (digits(f.el.value) === digits(n)) return f.el.value; }
      return false;
    } catch { return false; }
  }
  function questionText(field) {
    const hint = field.hint || "";
    return hint && /char(?:acter)?s?\b/i.test(hint) && !field.label.includes(hint)
      ? `${field.label} (${hint})`.slice(0, 2000) : field.label;
  }

  /** Questions for the AI. Don't split an option string into an ambiguous truncated choice. */
  function questionFor(item, id) {
    const f = item.field;
    return { id, question: questionText(f).slice(0, 2000),
      max_length: Number.isInteger(f.maxLength) ? Math.min(f.maxLength, 20000) : null,
      options: f.options?.length ? [...new Set(f.options.filter((o) => typeof o === "string" && o.length <= 300))].slice(0, 60) : null };
  }
  function questionsFor(items) {
    return items.filter((i) => i.status === "ai" && canAsk(i)).map((i, n) => ({ ...questionFor(i, `q${n}`), _item: i }));
  }
  /** Form structure for "Capture for dot": labels, types, options, our classification. Never values. */
  function capture(fields) {
    return fields.map((f) => ({ label: f.label.slice(0, 500), type: f.kind, kind: classify(f) || "unknown", name: String(f.name).slice(0, 200), required: Boolean(f.required),
      options: (f.options || []).slice(0, 200).map((o) => String(o).slice(0, 200)), html: shape(f.el) }));
  }
  /** The field's own tag and attributes only: no children (textarea text, options, selections) and no value/checked/selected. */
  function shape(el) {
    try {
      const c = el.cloneNode(false);
      for (const a of ["value", "checked", "selected", "data-initial-value", "placeholder-value"]) c.removeAttribute?.(a);
      if (c.isContentEditable || el.getAttribute?.("contenteditable") != null) c.textContent = "";
      return (c.outerHTML || "").replace(/\svalue="[^"]*"/gi, "").slice(0, 1500);
    } catch { return ""; }
  }

  // ---------------- reading the job posting on the page (for "Save this job") ----------------
  // 1) schema.org JobPosting data that most job sites embed for Google (exact, free, no AI);
  // 2) otherwise the page's heading and the main description block. You review the result before saving.
  const squash = (s) => String(s ?? "").replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  function htmlToText(html, doc = document) {
    const box = doc.createElement("div");
    box.innerHTML = String(html ?? "").replace(/<(br|\/p|\/li|\/h\d|\/div)\s*\/?>/gi, "$&\n").replace(/<li[^>]*>/gi, "$&• ");
    return squash(box.textContent);
  }
  function jobPostings(doc) {
    const out = [];
    const walk = (v) => {
      if (!v || typeof v !== "object") return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      const t = v["@type"]; if (t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"))) out.push(v);
      if (v["@graph"]) walk(v["@graph"]);
    };
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) { try { walk(JSON.parse(s.textContent)); } catch { /* not JSON */ } }
    return out;
  }
  function placeOf(jp) {
    const locs = [].concat(jp.jobLocation || []).map((l) => l?.address || l).map((a) => typeof a === "string" ? a : [a?.addressLocality, a?.addressRegion, a?.addressCountry?.name || a?.addressCountry].filter(Boolean).join(", "));
    const remote = /telecommute/i.test(String(jp.jobLocationType || "")) || /remote/i.test(locs.join(" "));
    const applicant = [].concat(jp.applicantLocationRequirements || []).map((r) => r?.name || r).filter((x) => typeof x === "string");
    return { location: [...new Set(locs.filter(Boolean))].join(" / ") || (remote ? "Remote" : ""), remote, applicant };
  }
  function salaryOf(jp) {
    const b = jp.baseSalary; if (!b) return "";
    const v = b.value || {}; const cur = b.currency || v.currency || "";
    const num = (n) => Number(n).toLocaleString("en-IN");
    const amt = v.minValue && v.maxValue ? `${num(v.minValue)} – ${num(v.maxValue)}` : v.value ? num(v.value) : v.minValue ? `from ${num(v.minValue)}` : "";
    return amt ? squash(`${cur} ${amt}${v.unitText ? ` per ${String(v.unitText).toLowerCase()}` : ""}`) : "";
  }
  const DESC_SELECTORS = [".jobs-description__content", ".jobs-box__html-content", ".show-more-less-html__markup", "[class*='job-desc']", "[class*='jobDesc']", "[class*='job_description']",
    "[class*='JobDescription']", "[class*='description__text']", "#jobDescriptionText", ".job-description", "[data-testid*='description']", "[class*='posting-page'] .section-wrapper", "article", "main"];
  /** LinkedIn's job id from any page that shows one job: /jobs/view/<id>, /jobs/view/<slug>-<id>, or ?currentJobId=<id>. */
  function linkedinJobId(loc = location) {
    if (!/(^|\.)linkedin\.com$/i.test(loc.hostname)) return "";
    const id = loc.pathname.match(/\/jobs\/view\/(?:[^/]*?-)?(\d{6,})(?:\/|$)/)?.[1] || new URLSearchParams(loc.search).get("currentJobId") || "";
    return /^\d{6,}$/.test(id) ? id : "";
  }
  const linkedinJobUrl = (id) => `https://www.linkedin.com/jobs/view/${id}`;

  /** "22 minutes ago", "Reposted 5 days ago", "2 weeks ago" -> YYYY-MM-DD ("" when there is no age). */
  function agoToDate(ago) {
    const m = String(ago || "").match(/(\d+)\s*(minute|hour|day|week|month)s?\s+ago/i);
    if (!m) return "";
    const n = Number(m[1]); const u = m[2].toLowerCase();
    const days = u === "minute" || u === "hour" ? 0 : u === "day" ? n : u === "week" ? n * 7 : n * 30;
    return new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  }

  /**
   * Second way to read a LinkedIn job, used when LinkedIn's public job page is busy (HTTP 429) or unreachable: the logged-in
   * page itself. Its class names are scrambled and change often, so only stable markers are used: the job panel's title is
   * the link to /jobs/view/<id>, the company is the element labelled "Company, <name>.", and the description is the
   * "expandable-text-box". The line under the title reads "India · 22 minutes ago · 49 people clicked apply".
   */
  function readLinkedInPage(doc, id) {
    if (!id) return null;
    const link = [...doc.querySelectorAll(`a[href*="/jobs/view/${id}"]`)].find((a) => squash(a.textContent));
    const title = link ? dedupe(squash(link.textContent)) : "";
    const label = doc.querySelector('[aria-label^="Company, "]')?.getAttribute("aria-label")
      || doc.querySelector('img[alt^="Company logo for, "]')?.getAttribute("alt")?.replace(/^Company logo for, /, "Company, ") || "";
    const company = squash(label.replace(/^Company,\s*/, "").replace(/\.$/, ""));
    if (!title || !company) return null;
    // the line under the title: walk up from the title link until a following sibling holds "·"
    let line = "";
    for (let el = link, i = 0; el && i < 5 && !line; el = el.parentElement, i++) {
      for (let next = el.nextElementSibling, k = 0; next && k < 3 && !line; next = next.nextElementSibling, k++) {   // skip empty spacer boxes
        const t = squash(next.textContent);
        if (t && t.includes("·") && t.length < 400) line = t;
      }
    }
    const parts = line.split("·").map((x) => squash(x)).filter(Boolean);
    const location = parts[0] && !/\bago\b|applicant|clicked|people/i.test(parts[0]) ? parts[0] : "";
    const box = doc.querySelector('[data-testid="expandable-text-box"]');
    const jd = squash(box?.innerText ?? box?.textContent);
    return { found: "linkedin-page", url: linkedinJobUrl(id), platform: "linkedin", title: title.slice(0, 300), company: company.slice(0, 200),
      location: location.slice(0, 200), remote: /\bremote\b/i.test(location + " " + title + " " + jd.slice(0, 1500)), applicant_locations: [], salary: "", employment_type: "",
      posted: agoToDate(line), applicants: parts.find((x) => /applicant|clicked apply/i.test(x)) || "", jd_text: jd.slice(0, 60000) };
  }

  /**
   * Logged-in LinkedIn pages carry no job data and change their class names often, so the extension reads LinkedIn's public
   * job page for the same id instead (/jobs-guest/jobs/api/jobPosting/<id>), whose layout is stable.
   */
  function parseLinkedInGuest(html, id) {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    const txt = (sel) => squash(doc.querySelector(sel)?.textContent);
    const title = txt(".topcard__title, h2.top-card-layout__title, h1");
    const company = txt(".topcard__org-name-link, .topcard__flavor a, .top-card-layout__second-subline a");
    const location = txt(".topcard__flavor--bullet");
    const criteria = [...doc.querySelectorAll(".description__job-criteria-item")].map((li) => [squash(li.querySelector("h3")?.textContent).toLowerCase(), squash(li.querySelector(".description__job-criteria-text")?.textContent)]);
    const crit = (k) => criteria.find(([h]) => h.includes(k))?.[1] || "";
    const descEl = doc.querySelector(".show-more-less-html__markup, .description__text");
    const posted = agoToDate(txt(".posted-time-ago__text"));
    return { found: "linkedin", url: linkedinJobUrl(id), platform: "linkedin", title: title.slice(0, 300), company: company.slice(0, 200), location: location.slice(0, 200),
      remote: /\bremote\b/i.test(location), applicant_locations: [], salary: txt(".salary, .compensation__salary"), employment_type: crit("employment"),
      seniority: crit("seniority"), posted, applicants: txt(".num-applicants__caption, .num-applicants__figure"),
      jd_text: descEl ? htmlToText(descEl.innerHTML, doc).slice(0, 60000) : "" };
  }

  function readJob(doc = document, loc = location) {
    const jp = jobPostings(doc)[0];
    const meta = (n) => doc.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content?.trim() || "";
    if (jp) {
      const org = jp.hiringOrganization; const place = placeOf(jp);
      return { found: "structured", url: loc.href, platform: platform(loc),
        title: squash(jp.title), company: squash(typeof org === "string" ? org : org?.name), location: place.location, remote: place.remote,
        applicant_locations: place.applicant, salary: salaryOf(jp), employment_type: [].concat(jp.employmentType || []).join(", "),
        posted: String(jp.datePosted || "").slice(0, 10), jd_text: htmlToText(jp.description, doc).slice(0, 60000) };
    }
    const fromLinkedIn = readLinkedInPage(doc, linkedinJobId(loc));
    if (fromLinkedIn) return fromLinkedIn;
    const h1 = squash(doc.querySelector("h1")?.textContent);
    const title = h1 || squash(meta("og:title")) || squash(doc.title);
    let jd = "";
    for (const sel of DESC_SELECTORS) { const el = doc.querySelector(sel); const t = squash(el?.innerText ?? el?.textContent); if (t.length > 300) { jd = t; break; } }
    const company = squash(doc.querySelector(".job-details-jobs-unified-top-card__company-name, .topcard__org-name-link, [class*='comp-name'], [class*='companyName'], [data-company-name]")?.textContent)
      || squash(meta("og:site_name"));
    const lid = linkedinJobId(loc);
    return { found: "page", url: lid ? linkedinJobUrl(lid) : loc.href, platform: platform(loc), title: title.slice(0, 300), company: company.slice(0, 200), location: "",
      remote: /\bremote\b/i.test(title + " " + jd.slice(0, 2000)), applicant_locations: [], salary: "", employment_type: "", posted: "", jd_text: jd.slice(0, 60000) };
  }

  globalThis.DotCore = { linkedinJobId, linkedinJobUrl, parseLinkedInGuest, readLinkedInPage, agoToDate, norm, clean, dedupe, platform, formRoot, labelFor, scan, classify, valueFor, matchOption, phoneParts, plan, apply, questionsFor, questionFor, canAsk, questionText, capture, setFile, peekOptions, sleep, visible, textOf, readJob };
})();
