/* Test-only widget emulation for synthetic fixtures. Mirrors how real sites behave:
   - data-react: React-style controlled inputs. React keeps a value tracker; an input event whose value equals the tracked value is ignored,
     so naive `el.value = x` never reaches app state. Only the native setter + input event (what the extension does) updates __state.
   - data-listbox: button that opens a role=listbox popup of role=option items (Workday, LinkedIn selects, SmartRecruiters).
   - data-typeahead: role=combobox input that shows suggestions after typing (LinkedIn city, Greenhouse location).
   - Buttons with data-nav (Next/Submit/Review) count clicks in __clicked: the extension must never press them. */
window.__state = {}; window.__clicked = [];
function reactify(el) {
  const proto = Object.getPrototypeOf(el); const desc = Object.getOwnPropertyDescriptor(proto, "value");
  let tracked = el.value;
  Object.defineProperty(el, "value", { configurable: true, get() { return desc.get.call(this); }, set(v) { tracked = String(v); desc.set.call(this, v); } });
  const onChange = () => { const v = desc.get.call(el); if (v === tracked) return; tracked = v; window.__state[el.name || el.id] = v; };
  el.addEventListener("input", onChange); el.addEventListener("change", onChange);
}
function listbox(btn) {
  const opts = JSON.parse(btn.dataset.listbox); const id = btn.id + "-lb";
  btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-controls", id); btn.type = "button";
  btn.addEventListener("keydown", (e) => { if (e.key === "Escape") document.getElementById(id)?.remove(); });
  btn.addEventListener("click", () => {
    if (document.getElementById(id)) { document.getElementById(id).remove(); return; }   // toggles like Workday
    const ul = document.createElement("ul"); ul.id = id; ul.setAttribute("role", "listbox"); ul.style.cssText = "position:absolute;background:#fff;border:1px solid #999;list-style:none;padding:4px;z-index:5";
    for (const o of opts) { const li = document.createElement("li"); li.setAttribute("role", "option"); li.textContent = o; li.style.padding = "2px";
      li.addEventListener("click", () => { btn.textContent = o; btn.dataset.value = o; window.__state[btn.dataset.name || btn.id] = o; ul.remove(); }); ul.appendChild(li); }
    btn.after(ul);
  });
}
function typeahead(inp) {
  const all = JSON.parse(inp.dataset.typeahead); const id = (inp.id || inp.name) + "-ta";
  inp.setAttribute("role", "combobox"); inp.setAttribute("aria-autocomplete", "list"); inp.setAttribute("aria-controls", id);
  let t; inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => {
    document.getElementById(id)?.remove(); const q = inp.value.toLowerCase(); if (!q) return;
    const ul = document.createElement("div"); ul.id = id; ul.setAttribute("role", "listbox");
    for (const o of all.filter((x) => x.toLowerCase().includes(q.split(",")[0].trim()))) { const d = document.createElement("div"); d.setAttribute("role", "option"); d.textContent = o;
      d.addEventListener("click", () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, o); window.__state[inp.name || inp.id] = o; window.__state[(inp.name || inp.id) + "__picked"] = true; ul.remove(); }); ul.appendChild(d); }
    inp.after(ul); }, 150); });
}
document.querySelectorAll("[data-react]").forEach(reactify);
document.querySelectorAll("[data-listbox]").forEach(listbox);
document.querySelectorAll("[data-typeahead]").forEach(typeahead);
document.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); window.__clicked.push(b.dataset.nav); }));
document.addEventListener("submit", (e) => { e.preventDefault(); window.__clicked.push("form-submit"); }, true);
