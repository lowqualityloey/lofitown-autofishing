param(
  [ValidateSet('install', 'uninstall')]
  [string]$Action = 'install',
  [string]$SourceDir = ''
)

$ErrorActionPreference = 'Stop'

$scriptDir = $PSScriptRoot
if (-not $scriptDir) { $scriptDir = Split-Path -Parent $PSCommandPath }
if ($SourceDir) { $source = (Resolve-Path -LiteralPath $SourceDir).Path }
else { $source = (Resolve-Path -LiteralPath (Join-Path $scriptDir '..\..')).Path }

$dest = Join-Path $env:LOCALAPPDATA 'AutoFish'
$helperSrc = Join-Path $source 'discord-presence.js'
$configSrc = Join-Path $source 'discord-presence.config.json'
$vbsSrc = Join-Path $scriptDir 'auto-presence-launcher.vbs'
$helperDest = Join-Path $dest 'discord-presence.js'
$vbsDest = Join-Path $dest 'auto-presence-launcher.vbs'
$configDest = Join-Path $dest 'presence.config.json'
$nodePathFile = Join-Path $dest 'node-path.txt'
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$protocolKey = 'HKCU:\Software\Classes\autofish-presence'
$oldStartupShortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\AutoFish Discord Presence.lnk'

function Stop-ManagedHelper {
  $pattern = [regex]::Escape($helperDest)
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine -match $pattern } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Find-Node {
  $node = $null
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { $node = $cmd.Source }
  if (-not $node -or -not (Test-Path -LiteralPath $node)) {
    $candidates = @(
      (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
      (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe'),
      (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe')
    )
    foreach ($candidate in $candidates) {
      if ($candidate -and (Test-Path -LiteralPath $candidate)) { $node = $candidate; break }
    }
  }
  if (-not $node -or -not (Test-Path -LiteralPath $node)) {
    throw 'Node.js was not found. Install Node.js 24 or later from https://nodejs.org/ and run setup again.'
  }
  $version = & $node --version 2>$null
  if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v(\d+)\.') {
    throw "Could not read the Node.js version from $node."
  }
  $major = [int]$Matches[1]
  if ($major -lt 24) {
    throw "Node.js 24 or later is needed. Found $version at $node."
  }
  return $node
}

try {
  if ($Action -eq 'install') {
    foreach ($required in @($helperSrc, $configSrc, $vbsSrc)) {
      if (-not (Test-Path -LiteralPath $required)) { throw "Missing file: $required" }
    }
    $node = Find-Node
    Stop-ManagedHelper
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
    Copy-Item -LiteralPath $helperSrc -Destination $helperDest -Force
    Copy-Item -LiteralPath $vbsSrc -Destination $vbsDest -Force
    $keptConfig = $false
    if (Test-Path -LiteralPath $configDest) {
      $keptConfig = $true
    } else {
      Copy-Item -LiteralPath $configSrc -Destination $configDest -Force
    }
    [System.IO.File]::WriteAllText($nodePathFile, $node + [Environment]::NewLine, [System.Text.Encoding]::ASCII)

    # No Windows login startup: remove the old auto-start shortcut if a previous build made one.
    if (Test-Path -LiteralPath $oldStartupShortcut) { Remove-Item -LiteralPath $oldStartupShortcut -Force }

    New-Item -Path $protocolKey -Force | Out-Null
    Set-Item -Path $protocolKey -Value 'URL:AutoFish Discord Presence'
    New-ItemProperty -Path $protocolKey -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
    $commandKey = Join-Path $protocolKey 'shell\open\command'
    New-Item -Path $commandKey -Force | Out-Null
    $command = '"{0}" "{1}"' -f $wscript, $vbsDest
    Set-Item -Path $commandKey -Value $command

    Write-Host "Installed AutoFish Discord link."
    Write-Host "  folder: $dest"
    Write-Host "  config: $configDest ($(if ($keptConfig) { 'kept existing' } else { 'saved default' }))"
    Write-Host "  node: $node"
    Write-Host "  link: autofish-presence://start"
    Write-Host "No Windows login startup was added. Turn on Discord status in AutoFish to start the helper; turn it off to stop it."
    exit 0
  }

  if ($Action -eq 'uninstall') {
    Stop-ManagedHelper
    if (Test-Path -LiteralPath $oldStartupShortcut) { Remove-Item -LiteralPath $oldStartupShortcut -Force }
    if (Test-Path -LiteralPath $protocolKey) { Remove-Item -Path $protocolKey -Recurse -Force }
    if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
    Write-Host "Removed the AutoFish Discord link, helper files and any old startup shortcut."
    exit 0
  }
} catch {
  Write-Host ("ERROR: " + $_.Exception.Message)
  exit 1
}
