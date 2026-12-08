// Antigravity CLI, locked down: no tools, no file/URL/command access, no app credentials in its environment.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sessionSettings = {
  toolPermission: "strict",
  historySize: 0,
  permissions: { allow: [], ask: [], deny: [
    "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)",
    "download_url(*)", "command(*)", "unsandboxed(*)", "mcp(*)",
  ] },
};

export async function runAntigravity({ system, task, reasoning, model }, ms) {
  // No app/database/API credentials in the model process environment.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    ["HOME", "PATH", "LANG", "LC_ALL", "USER", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"].includes(key)));
  env.AGY_CLI_DISABLE_AUTO_UPDATE = "true";
  const cwd = await mkdtemp(join(tmpdir(), "dot-answer-"));
  const modelArgs = model && model !== "default" ? ["--model", model] : [];
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn("agy", ["--disable-slash-commands", "--input-format", "stream-json", "--output-format", "stream-json",
        ...modelArgs,
        "--print-timeout", `${Math.ceil(ms / 1000)}s`, "--effort", reasoning === "off" ? "low" : reasoning,
        "--settings", JSON.stringify(sessionSettings), "--log-file", join(cwd, "agy.log")],
      { cwd, env, stdio: ["pipe", "pipe", "ignore"], detached: true });
      const kill = () => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* already exited */ } };
      const timer = setTimeout(() => { kill(); reject(new Error("Worker timed out")); }, ms);
      let output = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (data) => {
        output += data;
        if (output.length > 120_000) { kill(); reject(new Error("Worker response too large")); }
      });
      child.stdin.on("error", () => {});
      child.on("error", () => { clearTimeout(timer); reject(new Error("Could not launch Antigravity")); });
      child.on("close", (code) => {
        clearTimeout(timer);
        const final = output.split("\n").flatMap((line) => {
          try { const event = JSON.parse(line); return event.event === "result" ? [event.result] : []; }
          catch { return []; }
        }).at(-1);
        if (code === 0 && final?.status === "SUCCESS" && typeof final.response === "string") resolve(final.response);
        else reject(new Error("Antigravity did not return an answer"));
      });
      child.stdin.end(JSON.stringify({ event: "user", message: { content: `${system}\n\n${task}` } }) + "\n");
    });
  } finally { await rm(cwd, { recursive: true, force: true }); }
}
