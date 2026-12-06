import { chromium } from "playwright"; import fs from "node:fs"; import path from "node:path";
const dir = "extension/test/fixtures/live"; const core = fs.readFileSync("extension/core.js", "utf8");
const profile = JSON.parse(fs.readFileSync("extension/test/profile.fixture.json", "utf8"));
const b = await chromium.launch(); const out = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html"))) {
  const p = await b.newPage({ viewport: { width: 1280, height: 1800 } });
  await p.route("**/*", (r) => r.request().url().startsWith("https://example.com/") ? r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(dir, f)) }) : r.abort());
  await p.goto("https://example.com/apply"); await p.addScriptTag({ content: core });
  out[f] = await p.evaluate((profile) => DotCore.plan(DotCore.scan(), profile, {}).filter((i) => i.status !== "skip").map((i) => [i.field.label.slice(0, 60), i.kind, i.status]), profile);
  await p.close();
}
await b.close(); fs.writeFileSync("extension/test/fixtures/live/expected.json", JSON.stringify(out, null, 1)); console.log(Object.entries(out).map(([k, v]) => k + " " + v.length).join("\n"));
