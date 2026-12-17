<#
.SYNOPSIS
  Runs the automation against a freshly started local EMS app on THIS machine.

.DESCRIPTION
  1. Stops whatever Node process is listening on the EMS client and API ports (another EMS copy, an old dev server),
     so the tests can only reach the app started here. Docker containers are never stopped.
  2. Starts the local EMS app (EMS_APP_DIR in .env): its database container, migrations, shared package, then
     `npm run dev`, and waits until the client and the API answer.
  3. Runs Playwright, then stops the app it started (unless -KeepApp).

  Each tester keeps their own .env (gitignored) with their own EMS_APP_DIR and ADMIN_PASSWORD, so two testers with
  different local databases run the same code without a password mismatch.

.EXAMPLE
  .\scripts\run-local.ps1                                  # full flow, headed
  .\scripts\run-local.ps1 -Tests tests/setup -Project setup
  .\scripts\run-local.ps1 -Headless -KeepApp
#>
param(
  [string]$Tests = 'tests/full-flow',
  [string]$Project = 'full-flow',
  [switch]$Headless,
  [switch]$KeepApp,
  # Skip the database / migration / shared-package steps when nothing in the app changed (faster start).
  [switch]$SkipPrepare,
  # Do not publish the report to Surge or email it after the run.
  [switch]$NoShare
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# --- Read this tester's .env (simple KEY=VALUE lines) ---------------------------------------------------------------
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { throw "No .env here. Copy .env.example to .env and fill in EMS_APP_DIR and ADMIN_PASSWORD." }
$settings = @{}
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}
$appDir = $settings['EMS_APP_DIR']
# Without EMS_APP_DIR, an "ems-app" folder next to this project is used.
if (-not $appDir) { $appDir = Join-Path (Split-Path -Parent $root) 'ems-app' }
if (-not (Test-Path (Join-Path $appDir 'package.json'))) { throw "EMS_APP_DIR in .env must be the folder of your local EMS app (the one with package.json). Now: '$appDir'" }
# The password may live in .env or only in this terminal ($env:ADMIN_PASSWORD = '...'), for those who keep it out of files.
if (-not $settings['ADMIN_PASSWORD']) { $settings['ADMIN_PASSWORD'] = $env:ADMIN_PASSWORD }
if (-not $settings['ADMIN_PASSWORD']) { throw "ADMIN_PASSWORD is not set: put it in .env, or run `$env:ADMIN_PASSWORD = '<password>' first in this terminal." }

$baseUrl = if ($settings['EMS_BASE_URL']) { $settings['EMS_BASE_URL'] } else { 'http://localhost:5173' }
$apiUrl = if ($settings['EMS_API_URL']) { $settings['EMS_API_URL'] } else { 'http://localhost:4000/api' }
$ports = @(([Uri]$baseUrl).Port, ([Uri]$apiUrl).Port)

# --- 1. Free the ports -------------------------------------------------------------------------------------------
function Stop-PortOwners([int[]]$PortList) {
  foreach ($port in $PortList) {
    $owners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($procId in $owners) {
      $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
      if (-not $proc) { continue }
      if ($proc.ProcessName -ne 'node') {
        throw "Port $port is held by '$($proc.ProcessName)' (PID $procId), not a Node dev server. Not stopping it: free the port yourself or change EMS_BASE_URL/EMS_API_URL."
      }
      Write-Host "Stopping Node (PID $procId) on port $port"
      & taskkill.exe /PID $procId /T /F | Out-Null
    }
  }
}
Stop-PortOwners $ports
Start-Sleep -Seconds 2

# --- 2. Start the local EMS app ---------------------------------------------------------------------------------------
function Invoke-InApp([string]$Command) {
  Write-Host "> $Command   (in $appDir)"
  Push-Location $appDir
  try {
    & cmd.exe /c $Command
    if ($LASTEXITCODE -ne 0) { throw "'$Command' failed (exit $LASTEXITCODE)." }
  } finally { Pop-Location }
}

if (-not $SkipPrepare) {
  # The app's database port, from DATABASE_URL in the app's own .env. When something already listens there (a
  # database container started earlier), it is used as it is; otherwise the app's own container is started.
  $dbPort = $null
  $appEnv = Join-Path $appDir '.env'
  if (Test-Path $appEnv) {
    $dbLine = Get-Content $appEnv | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
    if ($dbLine -match '@[^:/]+:(\d+)/') { $dbPort = [int]$Matches[1] }
  }
  if ($dbPort -and (Get-NetTCPConnection -LocalPort $dbPort -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "Database already running on port $dbPort; not starting another one."
  } else {
    Invoke-InApp 'npm run db:up'               # starts only this app's own DB container
  }
  Invoke-InApp 'npm run build -w @ems/shared'
  Invoke-InApp 'npm run db:generate'
  Invoke-InApp 'npm run db:deploy'             # applies new migrations; never resets data
}

$logDir = Join-Path $root 'test-results'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'ems-app-dev.log'
Write-Host "Starting the EMS app (log: $log)"
$app = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "npm run dev > `"$log`" 2>&1" -WorkingDirectory $appDir -WindowStyle Hidden -PassThru

function Wait-Url([string]$Url, [int]$Seconds = 180) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
      if ($r.StatusCode -lt 500) { return }
    } catch { Start-Sleep -Seconds 2 }
    if ($app.HasExited) { throw "The EMS app stopped while starting. See $log" }
  }
  throw "$Url did not answer within $Seconds s. See $log"
}

$exitCode = 1
try {
  Wait-Url "$($apiUrl.TrimEnd('/'))/health"
  Wait-Url $baseUrl
  Write-Host "EMS app is up: $baseUrl (API $apiUrl)"

  # --- 3. Run the tests against it ----------------------------------------------------------------------------------
  $env:EMS_BASE_URL = $baseUrl
  $env:EMS_API_URL = $apiUrl
  $env:ADMIN_PASSWORD = $settings['ADMIN_PASSWORD']
  # The report is published and emailed by Playwright's share-report reporter when the run ends.
  if ($NoShare) { $env:REPORT_SHARE = 'false' }
  $pwArgs = @('playwright', 'test', $Tests, "--project=$Project")
  if (-not $Headless) { $pwArgs += '--headed' }
  Write-Host "> npx $($pwArgs -join ' ')"
  & npx.cmd @pwArgs
  $exitCode = $LASTEXITCODE
} finally {
  if ($KeepApp) {
    Write-Host "Leaving the EMS app running ($baseUrl)."
  } else {
    Write-Host 'Stopping the EMS app started by this script.'
    & taskkill.exe /PID $app.Id /T /F 2>$null | Out-Null
    Stop-PortOwners $ports
  }
}
exit $exitCode
