# Is the answer helper running, and until when?
$running = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*dot_answers.mjs*' }).Count -gt 0
$file = Join-Path $env:LOCALAPPDATA "JobTrackerHelper\session.json"
if ($running -and (Test-Path $file)) {
  $s = Get-Content $file -Raw | ConvertFrom-Json; $until = [datetime]::Parse($s.until)
  "Helper is running until $($until.ToString('HH:mm')) ($([math]::Max(0, [math]::Round(($until - (Get-Date)).TotalMinutes))) min left)."
} elseif ($running) { "Helper is running (no end time set)." } else { "Helper is not running." }
