// Claude Code and Codex CLIs, locked down the same way as Antigravity:
// no tools, no MCP servers, no settings/memory files, an empty temp folder, and no app credentials in the env.
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { runAntigravity } from "./agy.mjs";

export const ENGINES = ["claude", "codex", "antigravity"];
export const CLAUDE_MODELS = ["sonnet", "haiku", "opus"];
const WINDOWS = process.platform === "win32";
// Codex uses its own sign-in folder so the dot computer's other Codex login and instructions never apply.
export const CODEX_HOME = process.env.DOT_CODEX_HOME || join(homedir(), ".dot-answers", "codex");

// Only what a CLI needs to find its own sign-in and run. Windows needs its profile folders and system paths too.
// Matched case-insensitively because Windows spells PATH as "Path".
const ENV_ALLOW = ["HOME", "PATH", "LANG", "LC_ALL", "USER", "XDG_RUNTIME_DIR",
  "USERPROFILE", "USERNAME", "APPDATA", "LOCALAPPDATA", "HOMEDRIVE", "HOMEPATH", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR",
  "TEMP", "TMP", "COMSPEC", "PATHEXT", "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "NUMBER_OF_PROCESSORS"];
export function cleanEnv(extra = {}, source = process.env) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => ENV_ALLOW.includes(key.toUpperCase())));
  return { ...env, ...extra };
}

function run(cmd, args, { input, ms, cwd, env }) {
  return new Promise((resolve, reject) => {
    // POSIX: own process group so a timeout kills the CLI and its children. Windows: no new console window; taskkill /T does the same job.
    const child = spawn(cmd, args, { cwd, env, stdio: ["pipe", "pipe", "ignore"], detached: !WINDOWS, windowsHide: true });
    const kill = () => {
      try {
        if (WINDOWS) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        else process.kill(-child.pid, "SIGKILL");
      } catch { /* already exited */ }
    };
    const timer = setTimeout(() => { kill(); reject(new Error(`${cmd} timed out`)); }, ms);
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => { out += d; if (out.length > 200_000) { kill(); reject(new Error("Response too large")); } });
    child.stdin.on("error", () => {});
    child.on("error", () => { clearTimeout(timer); reject(new Error(`Could not launch ${cmd}`)); });
    child.on("close", (code) => { clearTimeout(timer); if (code === 0) resolve(out); else reject(new Error(`${cmd} exited ${code}`)); });
    child.stdin.end(input);
  });
}

// The system prompt (rules + profile + resume facts) goes in a file, not on the command line:
// Windows caps a command line at 32,767 characters. Haiku is the default: short form answers don't need a bigger model.
export function claudeArgs(systemFile, model, reasoning) {
  return ["-p", "--tools", "", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--setting-sources", "",
    "--disable-slash-commands", "--no-session-persistence", "--system-prompt-file", systemFile,
    "--model", CLAUDE_MODELS.includes(model) ? model : "haiku", "--effort", reasoning === "off" ? "low" : reasoning,
    "--output-format", "json"];
}

export async function runClaude({ system, task, reasoning, model }, ms) {
  const cwd = await mkdtemp(join(tmpdir(), "dot-answer-"));
  try {
    const systemFile = join(cwd, "system.txt");
    await writeFile(systemFile, system, "utf8");
    // Skipping non-essential traffic (update checks, telemetry) cuts a cold start from ~60 s to ~2.5 s on Windows.
    const out = await run("claude", claudeArgs(systemFile, model, reasoning), { input: task, ms, cwd,
      env: cleanEnv({ CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1", DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" }) });
    const r = JSON.parse(out);
    if (r.is_error || typeof r.result !== "string" || !r.result.trim()) throw new Error("Claude did not return an answer");
    return r.result;
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

export async function runCodex({ system, task, reasoning }, ms) {
  const cwd = await mkdtemp(join(tmpdir(), "dot-answer-"));
  try {
    const last = join(cwd, "answer.txt");
    await run("codex", ["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "-s", "read-only", "-C", cwd,
      "-c", "project_doc_max_bytes=0", "-c", `model_reasoning_effort=${reasoning === "off" ? "low" : reasoning}`, "-o", last, "-"],
    { input: `${system}\n\n${task}`, ms, cwd, env: cleanEnv({ CODEX_HOME }) });
    const text = (await readFile(last, "utf8")).trim();
    if (!text) throw new Error("Codex did not return an answer");
    return text;
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

export const RUNNERS = { claude: runClaude, codex: runCodex, antigravity: runAntigravity };

/**
 * Try the chosen engine, then fall through to the next free engine if it fails fast
 * (for example Claude's usage limit). Codex is only used when chosen. Returns { text, engine }.
 */
export async function answerWith(task, ms, runners = RUNNERS) {
  const order = [task.engine, ...["claude", "antigravity"].filter((e) => e !== task.engine)];
  const deadline = Date.now() + ms;
  let lastError;
  for (const engine of order) {
    const left = deadline - Date.now();
    if (left < (engine === "antigravity" ? 12_000 : 6_000)) break;
    try { return { text: await runners[engine](task, left), engine }; }
    catch (e) { lastError = e; }
  }
  throw lastError ?? new Error("No engine had time to answer");
}
