# Creates the "Job Tracker Backup" scheduled task: every Sunday at 8 PM, run backup-db.ps1 with no window.
# If the laptop is off at that time, it runs the next time Windows is on. Your normal user rights, no admin.
# Remove it any time with uninstall-backup.ps1.
$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "backup-db.ps1"
$action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At "20:00"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName "Job Tracker Backup" -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description "Weekly copy of the job-tracker database to D:\JobTrackerBackups (keeps 8). Repo: worker/windows/backup-db.ps1" -Force | Out-Null
"Installed. Runs every Sunday at 8 PM. Copies and log: D:\JobTrackerBackups"
