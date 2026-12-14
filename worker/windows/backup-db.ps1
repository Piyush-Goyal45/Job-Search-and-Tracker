# Copies your whole job-tracker database (schema "public": jobs, companies, resumes, emails, settings...) into one file.
# Run by the "Job Tracker Backup" scheduled task every Sunday at 8 PM, or by hand at any time.
# Reads OWNER_DATABASE_URL from the repo's .env.local. Keeps the newest 8 copies in D:\JobTrackerBackups.
param([string]$Folder = "D:\JobTrackerBackups", [int]$Keep = 8)
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
New-Item -ItemType Directory -Force $Folder | Out-Null
$log = Join-Path $Folder "backup.log"
function Write-Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Add-Content -Path $log -Encoding utf8 }

try {
  $line = Get-Content (Join-Path $repo ".env.local") | Where-Object { $_ -match '^\s*OWNER_DATABASE_URL\s*=' } | Select-Object -First 1
  if (-not $line) { throw "OWNER_DATABASE_URL is missing from .env.local" }
  $url = ($line -replace '^\s*OWNER_DATABASE_URL\s*=\s*', '').Trim().Trim('"')
  # pg_dump needs a session connection: Supabase's session pooler is the same host on port 5432 (6543 is per-transaction).
  $url = $url -replace ':6543/', ':5432/'

  $pgDump = @("D:\PostgreSQL\18\bin\pg_dump.exe", (Get-Command pg_dump.exe -ErrorAction SilentlyContinue).Source) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if (-not $pgDump) { throw "pg_dump.exe not found (install PostgreSQL client tools)" }

  $file = Join-Path $Folder ("job-tracker-{0}.dump" -f (Get-Date -Format "yyyy-MM-dd_HHmm"))
  $env:PGSSLMODE = "require"
  & $pgDump --dbname=$url --schema=public --format=custom --no-owner --no-privileges --file=$file 2>&1 | ForEach-Object { Write-Log "pg_dump: $_" }
  if ($LASTEXITCODE -ne 0) { if (Test-Path $file) { Remove-Item $file -Force }; throw "pg_dump failed with exit code $LASTEXITCODE" }

  $size = [math]::Round((Get-Item $file).Length / 1KB)
  Write-Log "OK  $file  ($size KB)"
  Get-ChildItem $Folder -Filter "job-tracker-*.dump" | Sort-Object Name -Descending | Select-Object -Skip $Keep | ForEach-Object {
    Remove-Item $_.FullName -Force; Write-Log "deleted old copy $($_.Name)"
  }
  "Backup saved: $file ($size KB)"
} catch {
  Write-Log "FAILED  $($_.Exception.Message)"
  throw
}
