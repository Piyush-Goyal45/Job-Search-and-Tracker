# Keeps the answer helper (worker/dot_answers.mjs) running on this Windows laptop, restarting it 5 s after any crash.
# Normally started by start-helper-session.ps1 with -StopAt: the helper then stops itself at that time and is not restarted.
# Settings come from worker/.env.dot (git-ignored). Log: %LOCALAPPDATA%\JobTrackerHelper\helper.log
param([string]$StopAt = "")
$ErrorActionPreference = "Continue"
$worker = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $worker ".env.dot"
$logDir = Join-Path $env:LOCALAPPDATA "JobTrackerHelper"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "helper.log"
$session = Join-Path $logDir "session.json"
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = "C:\Program Files\nodejs\node.exe" }

function Write-HelperLog([string]$text) {
  if ((Test-Path $log) -and ((Get-Item $log).Length -gt 1MB)) { Move-Item -Force $log "$log.old" }
  Add-Content -Path $log -Value ("{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $text) -Encoding utf8
}
function Test-WindowOver { return ($StopAt -ne "") -and ((Get-Date) -ge [datetime]::Parse($StopAt)) }

if ($StopAt -ne "") { $env:DOT_STOP_AT = $StopAt }
while ($true) {
  if (Test-WindowOver) { Write-HelperLog "applying window over"; break }
  if (-not (Test-Path $envFile)) { Write-HelperLog "missing $envFile; retrying in 60 s"; Start-Sleep -Seconds 60; continue }
  Write-HelperLog "starting helper"
  & $node "--env-file=$envFile" (Join-Path $worker "dot_answers.mjs") 2>&1 | ForEach-Object { Write-HelperLog "$_" }
  if (Test-WindowOver) { Write-HelperLog "applying window over"; break }
  Write-HelperLog "helper exited (code $LASTEXITCODE); restarting in 5 s"
  Start-Sleep -Seconds 5
}
Remove-Item -Force $session -ErrorAction SilentlyContinue
