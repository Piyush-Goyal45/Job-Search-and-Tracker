# Stop the answer helper now (before its applying window ends).
param([switch]$Quiet)
$stopped = 0
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*run-helper.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $stopped++ }
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*dot_answers.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $stopped++ }
Remove-Item -Force (Join-Path $env:LOCALAPPDATA "JobTrackerHelper\session.json") -ErrorAction SilentlyContinue
if (-not $Quiet) { if ($stopped) { "Helper stopped." } else { "Helper was not running." } }
