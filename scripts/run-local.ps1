<#
.SYNOPSIS
  Runs the automation against a freshly started local EMS app on THIS machine.

.DESCRIPTION
  1. Stops whatever Node process is listening on the EMS client and API ports (another EMS copy, an old dev server),
     so the tests can only reach the app started here. Docker containers are never stopped.
  2. Ensures Docker Desktop is running and starts the local EMS database container (without touching any other
     containers), runs migrations, builds the shared package, starts `npm run dev`, and waits until the client,
     API, and database answer.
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

function Test-TcpPort([int]$Port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(500, $false)) {
      $client.EndConnect($iar)
      return $true
    }
    return $false
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Invoke-DockerQuiet([string[]]$DockerArgs) {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & docker @DockerArgs *> $null
    return ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $prevPref
  }
}

function Ensure-Docker {
  if (Invoke-DockerQuiet @('info')) { return }

  $candidates = @(
    (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Docker\Docker\Docker Desktop.exe'),
    (Join-Path $env:LocalAppData 'Programs\Docker\Docker Desktop.exe')
  ) | Where-Object { $_ -and (Test-Path $_) }

  $desktop = $candidates | Select-Object -First 1
  if (-not $desktop) {
    throw 'Docker is not running and Docker Desktop was not found. Start Docker and try again.'
  }

  Write-Host 'Starting Docker Desktop...'
  Start-Process -FilePath $desktop | Out-Null
  $deadline = (Get-Date).AddSeconds(180)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    if (Invoke-DockerQuiet @('info')) {
      Write-Host 'Docker is ready.'
      return
    }
  }
  throw 'Docker did not become ready within 180 s.'
}

function Find-ContainerByPort([int]$Port) {
  if (-not $Port) { return $null }
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $ids = & docker ps -aq 2>$null
    foreach ($id in $ids) {
      if (-not $id) { continue }
      $portsJson = & docker inspect --format '{{json .HostConfig.PortBindings}}' $id 2>$null
      if ($portsJson -and $portsJson -match "`"HostPort`":`"$Port`"") {
        return (& docker inspect --format '{{.Name}}' $id 2>$null).TrimStart('/')
      }
    }
    return $null
  } finally {
    $ErrorActionPreference = $prevPref
  }
}

function Wait-DatabaseReady([int]$Port, [string]$ContainerName, [int]$Seconds = 60) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (-not $Port -or (Test-TcpPort $Port)) {
      if (-not $ContainerName) { return }
      if (Invoke-DockerQuiet @('exec', $ContainerName, 'pg_isready', '-q')) { return }
    }
    Start-Sleep -Seconds 2
  }
  throw "Database on port $Port did not become ready within $Seconds s."
}

# The app's database port, from DATABASE_URL in the app's own .env.
$dbPort = $null
$appEnv = Join-Path $appDir '.env'
if (Test-Path $appEnv) {
  $dbLine = Get-Content $appEnv | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
  if ($dbLine -match '@[^:/]+:(\d+)/') { $dbPort = [int]$Matches[1] }
}

if ($dbPort -and (Test-TcpPort $dbPort)) {
  Write-Host "Database already running on port $dbPort; not starting another one."
} else {
  Ensure-Docker
  # Docker Desktop auto-starts containers with restart=unless-stopped; give them a brief moment before starting manually.
  $containerName = Find-ContainerByPort $dbPort
  if ($dbPort -and -not (Test-TcpPort $dbPort)) {
    if ($containerName) {
      Write-Host "Starting database container '$containerName' on port $dbPort..."
      & docker start $containerName | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Failed to start database container '$containerName'." }
    } else {
      $prevPgPort = $env:POSTGRES_PORT
      if ($dbPort) { $env:POSTGRES_PORT = "$dbPort" }
      try {
        Invoke-InApp 'npm run db:up'               # starts only this app's own DB container
      } finally {
        $env:POSTGRES_PORT = $prevPgPort
      }
      $containerName = Find-ContainerByPort $dbPort
    }
  }
  Wait-DatabaseReady -Port $dbPort -ContainerName $containerName
}

if (-not $SkipPrepare) {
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
      if ($r.StatusCode -lt 500) {
        if ($Url -match '/health$' -and $r.Content -match '"database"\s*:\s*"down"') {
          Start-Sleep -Seconds 2
          continue
        }
        return
      }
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
  # This script always tests the local app, whatever TEST_ENV the .env holds (dev would ask for ADMIN_PASSWORD_DEV).
  $env:TEST_ENV = 'qa'
  $env:EMS_BASE_URL = $baseUrl
  $env:EMS_API_URL = $apiUrl
  $env:ADMIN_PASSWORD = $settings['ADMIN_PASSWORD']
  # The report is published and emailed by Playwright's share-report reporter when the run ends.
  if ($NoShare) { $env:REPORT_SHARE = 'false' }
  $pwArgs = @('playwright', 'test', $Tests, "--project=$Project")
  if ($Headless) { $env:HEADLESS = 'true' } else { $pwArgs += '--headed' }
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
