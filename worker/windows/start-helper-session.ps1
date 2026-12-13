# Start the answer helper for your applying window, hidden, and let it stop by itself when the time is up.
#   powershell -ExecutionPolicy Bypass -File worker\windows\start-helper-session.ps1            (4 hours)
#   powershell -ExecutionPolicy Bypass -File worker\windows\start-helper-session.ps1 -Hours 3
# Stop early with stop-helper-session.ps1. Check with helper-status.ps1.
param([double]$Hours = 4, [double]$Minutes = 0)
$ErrorActionPreference = "Stop"
$span = if ($Minutes -gt 0) { [TimeSpan]::FromMinutes($Minutes) } else { [TimeSpan]::FromHours($Hours) }
if ($span.TotalMinutes -lt 1 -or $span.TotalHours -gt 12) { throw "Choose between 1 minute and 12 hours." }
& (Join-Path $PSScriptRoot "stop-helper-session.ps1") -Quiet      # never two helpers at once
$until = (Get-Date).Add($span)
$stopAt = $until.ToString("o")
$logDir = Join-Path $env:LOCALAPPDATA "JobTrackerHelper"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$script = Join-Path $PSScriptRoot "run-helper.ps1"
$p = Start-Process -FilePath "conhost.exe" -ArgumentList "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`" -StopAt `"$stopAt`"" -PassThru -WindowStyle Hidden
@{ started = (Get-Date).ToString("o"); until = $stopAt; launcher_pid = $p.Id } | ConvertTo-Json | Set-Content -Path (Join-Path $logDir "session.json") -Encoding utf8
"Helper started. It stops by itself at $($until.ToString('HH:mm')) ($([math]::Round($span.TotalHours, 2)) h). Log: $logDir\helper.log"
