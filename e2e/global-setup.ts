import { execFileSync } from "node:child_process";
import path from "node:path";

export default function globalSetup() {
  if (process.env.BASE_URL) return; // smoke run against live: never reseed
  const py = path.join(process.env.HOME!, "workspace/job_hunt/.venv/bin/python");
  execFileSync(py, ["seed.py", process.env.E2E_DB_SCHEMA || "test", "--reset", "--fixtures"], { cwd: path.join(__dirname, "../worker"), stdio: "inherit" });
}
