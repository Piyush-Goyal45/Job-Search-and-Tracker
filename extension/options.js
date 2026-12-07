const $ = (id) => document.getElementById(id);
chrome.storage.local.get(["baseUrl", "token"]).then((c) => { $("u").value = c.baseUrl || "https://company-records-opal.vercel.app"; $("t").value = c.token || ""; });
$("save").onclick = async () => {
  const baseUrl = $("u").value.trim().replace(/\/+$/, ""), token = $("t").value.trim();
  await chrome.storage.local.set({ baseUrl, token });
  $("s").textContent = "Testing…"; $("s").className = "";
  try {
    const r = await fetch(baseUrl + "/api/autofill/profile", { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    $("s").textContent = `Connected. Filling as ${j.profile.full_name || "(no name yet)"}.`; $("s").className = "ok";
  } catch (e) { $("s").textContent = `Not connected: ${e.message}`; $("s").className = "bad"; }
};
