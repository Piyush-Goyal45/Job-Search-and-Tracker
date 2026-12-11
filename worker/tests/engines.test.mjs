import test from "node:test";
import assert from "node:assert/strict";
import { answerWith, claudeArgs, cleanEnv } from "../engines.mjs";

const ok = (text) => async () => text;
const fail = async () => { throw new Error("limit reached"); };

test("chosen engine answers", async () => {
  const r = await answerWith({ engine: "codex" }, 30_000, { codex: ok("C"), claude: fail, antigravity: fail });
  assert.deepEqual(r, { text: "C", engine: "codex" });
});
test("Claude failing falls through to Antigravity, never Codex", async () => {
  let codexCalled = false;
  const r = await answerWith({ engine: "claude" }, 30_000, { claude: fail, antigravity: ok("A"), codex: async () => { codexCalled = true; return "X"; } });
  assert.deepEqual(r, { text: "A", engine: "antigravity" });
  assert.equal(codexCalled, false);
});
test("Codex failing tries Claude next", async () => {
  const r = await answerWith({ engine: "codex" }, 30_000, { codex: fail, claude: ok("L"), antigravity: fail });
  assert.equal(r.engine, "claude");
});
test("no time left: does not start Antigravity", async () => {
  let started = false;
  await assert.rejects(answerWith({ engine: "claude" }, 9_000, { claude: fail, antigravity: async () => { started = true; return "A"; } }));
  assert.equal(started, false);
});
test("Claude runs with no tools, MCP, settings or slash commands", () => {
  const a = claudeArgs("/tmp/x/system.txt", "nope", "off");
  assert.equal(a[a.indexOf("--tools") + 1], "");
  assert.ok(a.includes("--strict-mcp-config") && a.includes("--disable-slash-commands") && a.includes("--no-session-persistence"));
  assert.equal(a[a.indexOf("--setting-sources") + 1], "");
  assert.equal(a[a.indexOf("--model") + 1], "haiku");
  assert.equal(a[a.indexOf("--effort") + 1], "low");
  assert.equal(a[a.indexOf("--system-prompt-file") + 1], "/tmp/x/system.txt");
  assert.ok(!a.includes("--system-prompt"), "the prompt never goes on the command line (Windows length limit)");
});
test("the CLI environment keeps Windows profile paths (any case) and drops app secrets", () => {
  const env = cleanEnv({ X: "1" }, { Path: "C:\\bin", USERPROFILE: "C:\\Users\\a", APPDATA: "C:\\Users\\a\\AppData\\Roaming", SystemRoot: "C:\\Windows",
    DATABASE_URL: "postgres://secret", DOT_QUEUE_SECRET: "s", DOT_QUEUE_DATABASE_URL: "postgres://q", ANTHROPIC_API_KEY: "k" });
  assert.deepEqual(Object.keys(env).sort(), ["APPDATA", "Path", "SystemRoot", "USERPROFILE", "X"]);
});
