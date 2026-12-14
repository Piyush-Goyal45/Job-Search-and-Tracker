# Removes the "Job Tracker Backup" scheduled task. Existing copies in D:\JobTrackerBackups are kept.
Unregister-ScheduledTask -TaskName "Job Tracker Backup" -Confirm:$false -ErrorAction SilentlyContinue
"Removed the weekly backup task. Your existing backup files were not touched."
