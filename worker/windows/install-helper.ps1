# Creates the "Job Tracker Helper" scheduled task: at your Windows log-on, run run-helper.ps1 with no window.
# Your normal user rights, no admin. Remove it any time with uninstall-helper.ps1.
$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "run-helper.ps1"
$action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName "Job Tracker Helper" -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description "Answers job-application questions from the dashboard queue with Claude Code (Haiku). Repo: worker/windows/run-helper.ps1" -Force | Out-Null
Start-ScheduledTask -TaskName "Job Tracker Helper"
"Installed and started. Log: $env:LOCALAPPDATA\JobTrackerHelper\helper.log"
