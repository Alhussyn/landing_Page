[CmdletBinding()]
param(
  [int]$Port = 0,
  [switch]$NoWatch
)

$ErrorActionPreference = 'Stop'
$ProjectDir = $PSScriptRoot

function Resolve-CloudflaredPath {
  $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }

  $candidates = @(
    "$env:ProgramFiles\cloudflared\cloudflared.exe",
    "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path $candidate)) {
      return $candidate
    }
  }
  return $null
}

function Get-EnvPort {
  $envFile = Join-Path $ProjectDir '.env'
  if (Test-Path $envFile) {
    $line = Get-Content $envFile | Where-Object { $_ -match '^\s*PORT\s*=\s*(\d+)\s*$' } | Select-Object -First 1
    if ($line -and ($line -match '^\s*PORT\s*=\s*(\d+)\s*$')) {
      return [int]$Matches[1]
    }
  }
  return 3000
}

function Test-PortListening([int]$CheckPort) {
  $conn = Get-NetTCPConnection -LocalPort $CheckPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  return $null -ne $conn
}

$cloudflaredExe = Resolve-CloudflaredPath
if (-not $cloudflaredExe) {
  Write-Host 'cloudflared is not installed.' -ForegroundColor Red
  Write-Host 'Install the official Cloudflare client on Windows with:' -ForegroundColor Yellow
  Write-Host '  winget install --id Cloudflare.cloudflared -e' -ForegroundColor Cyan
  exit 1
}

$envPort = Get-EnvPort
if ($Port -gt 0) {
  $targetPort = $Port
} elseif (Test-PortListening 3200) {
  $targetPort = 3200
} elseif (Test-PortListening $envPort) {
  $targetPort = $envPort
} else {
  $targetPort = $envPort
}

$serverProcess = $null
$startedServer = $false

try {
  if (Test-PortListening $targetPort) {
    Write-Host "Reusing already-running DVTCH server on http://localhost:$targetPort" -ForegroundColor Green
  } else {
    $nodeArgs = if ($NoWatch) { @('server.js') } else { @('--watch', 'server.js') }
    Write-Host "Starting DVTCH server on port $targetPort ($($nodeArgs -join ' '))..." -ForegroundColor Cyan

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'node'
    $psi.Arguments = ($nodeArgs -join ' ')
    $psi.WorkingDirectory = $ProjectDir
    $psi.UseShellExecute = $false
    $psi.EnvironmentVariables['PORT'] = [string]$targetPort

    $serverProcess = [System.Diagnostics.Process]::Start($psi)
    $startedServer = $true

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 300
      if ($serverProcess.HasExited) {
        throw "DVTCH server exited unexpectedly with code $($serverProcess.ExitCode)."
      }
      if (Test-PortListening $targetPort) {
        $ready = $true
        break
      }
    }
    if (-not $ready) {
      throw "Timed out waiting for DVTCH server on port $targetPort."
    }
    Write-Host "DVTCH server ready at http://localhost:$targetPort" -ForegroundColor Green
  }

  Write-Host ''
  Write-Host 'Starting Cloudflare Quick Tunnel (temporary https://*.trycloudflare.com URL)...' -ForegroundColor Cyan
  Write-Host 'SECURITY NOTE: Anyone with the public URL can access this preview server. Press Ctrl+C to stop.' -ForegroundColor Yellow
  Write-Host ''

  & $cloudflaredExe tunnel --url "http://localhost:$targetPort" --no-autoupdate
} finally {
  if ($startedServer -and $serverProcess -and (-not $serverProcess.HasExited)) {
    Write-Host 'Stopping local DVTCH server started by preview script...' -ForegroundColor DarkGray
    Stop-Process -Id $serverProcess.Id -Force -ErrorAction SilentlyContinue
  }
}
