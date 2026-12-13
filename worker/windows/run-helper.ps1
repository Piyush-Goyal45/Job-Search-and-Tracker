# Keeps the answer helper (worker/dot_answers.mjs) running on this Windows laptop.
# Started at log-on by the "Job Tracker Helper" scheduled task (see install-helper.ps1). Restarts the helper 5 s after it exits.
# Settings come from worker/.env.dot (git-ignored). Log: %LOCALAPPDATA%\JobTrackerHelper\helper.log
$ErrorActionPreference = "Continue"
$worker = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $worker ".env.dot"
$logDir = Join-Path $env:LOCALAPPDATA "JobTrackerHelper"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "helper.log"
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = "C:\Program Files\nodejs\node.exe" }

function Write-HelperLog([string]$text) {
  if ((Test-Path $log) -and ((Get-Item $log).Length -gt 1MB)) { Move-Item -Force $log "$log.old" }
  Add-Content -Path $log -Value ("{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $text) -Encoding utf8
}

while ($true) {
  if (-not (Test-Path $envFile)) { Write-HelperLog "missing $envFile; retrying in 60 s"; Start-Sleep -Seconds 60; continue }
  Write-HelperLog "starting helper"
  & $node "--env-file=$envFile" (Join-Path $worker "dot_answers.mjs") 2>&1 | ForEach-Object { Write-HelperLog "$_" }
  Write-HelperLog "helper exited (code $LASTEXITCODE); restarting in 5 s"
  Start-Sleep -Seconds 5
}
