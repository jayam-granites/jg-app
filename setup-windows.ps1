$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error 'setup-windows.ps1 must be run from an Administrator PowerShell window. Right-click PowerShell and choose "Run as administrator".'
    exit 1
}

$root = $PSScriptRoot
Set-Location -LiteralPath $root

$env:PM2_HOME = Join-Path $env:LOCALAPPDATA 'jg-app\pm2'
$env:PATH = "$(Join-Path $env:USERPROFILE '.bun\bin');$(Join-Path $env:APPDATA 'npm');$env:PATH"

New-Item -ItemType Directory -Force -Path (Join-Path $root 'logs') | Out-Null
New-Item -ItemType Directory -Force -Path $env:PM2_HOME | Out-Null

function Resolve-CommandPath {
    param([Parameter(Mandatory = $true)][string]$Name)

    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if (-not $command) { return $null }
    return $command.Source
}

$pm2 = Resolve-CommandPath -Name 'pm2.cmd'
$caddy = Resolve-CommandPath -Name 'caddy.exe'
if (-not $pm2 -or -not $caddy) {
    if (-not $pm2) { Write-Error 'PM2 is missing. Install with: npm install -g pm2' }
    if (-not $caddy) { Write-Error 'Caddy is missing. Install with: winget install --id CaddyServer.Caddy --accept-package-agreements --accept-source-agreements' }
    Write-Error 'Reopen PowerShell after installing so PATH is refreshed, then re-run setup-windows.ps1.'
    exit 1
}

$ecosystem = Join-Path $root 'ecosystem.config.cjs'
$caddyfile = Join-Path $root 'Caddyfile'

Write-Host '==> Adding jgapp.local hosts aliases...'
$hostsFile = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
if (-not (Select-String -LiteralPath $hostsFile -SimpleMatch -Pattern 'jgapp.local')) {
    Add-Content -LiteralPath $hostsFile -Value "`n127.0.0.1 jgapp.local api.jgapp.local"
}
ipconfig /flushdns | Out-Null

Write-Host '==> Configuring Windows Firewall for Caddy on TCP 80 (Private)...'
$ruleName = 'JGApp-Caddy-HTTP'
if (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue) {
    Set-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -Profile Private
} else {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -Profile Private | Out-Null
}

Write-Host '==> Registering the JGAppAutoStart scheduled task...'
$startScript = Join-Path $root 'start-app.ps1'
$powershellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$taskArguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $startScript
$action = New-ScheduledTaskAction -Execute $powershellExe -Argument $taskArguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$taskPrincipal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)

Register-ScheduledTask -TaskName 'JGAppAutoStart' -Action $action -Trigger $trigger -Principal $taskPrincipal -Settings $settings -Force | Out-Null

Write-Host '==> Validating Caddyfile...'
& $caddy validate --config $caddyfile --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw 'Caddyfile validation failed.' }

Write-Host '==> Starting the stack with PM2...'
& $pm2 startOrReload $ecosystem
if ($LASTEXITCODE -ne 0) { throw 'pm2 startOrReload failed.' }
& $pm2 save | Out-Null

Write-Host ''
Write-Host '==> Setup complete.'
Write-Host "Local PC URL:      http://$($env:COMPUTERNAME).local"
Write-Host 'LAN/Wi-Fi URLs:'
$wifiAddresses = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object {
        $_.InterfaceOperationalStatus -eq 'Up' -and
        $_.IPAddress -ne '127.0.0.1' -and
        $_.IPAddress -notlike '169.254*'
    }
if ($wifiAddresses) {
    $wifiAddresses | ForEach-Object { Write-Host ("  http://{0}  ({1})" -f $_.IPAddress, $_.InterfaceAlias) }
} else {
    Write-Host '  No active non-loopback IPv4 address found.'
}
Write-Host ''
& $pm2 list
