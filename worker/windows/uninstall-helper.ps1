# Stops the helper and removes the "Job Tracker Helper" scheduled task.
Stop-ScheduledTask -TaskName "Job Tracker Helper" -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*dot_answers.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*run-helper.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Unregister-ScheduledTask -TaskName "Job Tracker Helper" -Confirm:$false -ErrorAction SilentlyContinue
"Removed."
