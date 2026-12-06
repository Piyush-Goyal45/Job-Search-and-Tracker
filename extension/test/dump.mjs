// Prints how the engine reads each fixture: label | widget | class | planned value | status. Usage: node dump.mjs file.html [host]
import { chromium } from "playwright";
import fs from "node:fs";
const [file, host = "example.com"] = process.argv.slice(2);
const core = fs.readFileSync(new URL("../core.js", import.meta.url), "utf8");
const profile = JSON.parse(fs.readFileSync(new URL("./profile.fixture.json", import.meta.url), "utf8"));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 1800 } });
await p.route("**/*", (r) => r.request().url().startsWith(`https://${host}/`) ? r.fulfill({ contentType: "text/html", body: fs.readFileSync(file, "utf8") }) : r.abort());
await p.goto(`https://${host}/apply`); await p.addScriptTag({ content: core });
const rows = await p.evaluate((profile) => { const C = DotCore; return C.plan(C.scan(), profile, { platformName: "LinkedIn" }).map((i) => [i.field.label.slice(0, 70), i.field.kind, i.kind, String(i.value ?? "").slice(0, 40), i.status, (i.field.options||[]).slice(0,4).join("/")]); }, profile);
for (const r of rows) console.log(r.join(" | "));
await b.close();
