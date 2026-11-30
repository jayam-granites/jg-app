$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$root = $PSScriptRoot
Set-Location -LiteralPath $root

# Keep PM2_HOME identical in deploy.ps1, start-app.ps1 and setup-windows.ps1.
$env:PM2_HOME = Join-Path $env:LOCALAPPDATA 'jg-app\pm2'
$env:PATH = "$(Join-Path $env:USERPROFILE '.bun\bin');$(Join-Path $env:APPDATA 'npm');$env:PATH"

New-Item -ItemType Directory -Force -Path (Join-Path $root 'logs') | Out-Null
New-Item -ItemType Directory -Force -Path $env:PM2_HOME | Out-Null

function Resolve-CommandPath {
    param([Parameter(Mandatory = $true)][string]$Name)

    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if (-not $command) {
        throw "$Name was not found. Install PM2/Caddy/Bun, then reopen PowerShell so PATH is refreshed."
    }
    return $command.Source
}

$bun = Resolve-CommandPath -Name 'bun.exe'
$pm2 = Resolve-CommandPath -Name 'pm2.cmd'
$caddy = Resolve-CommandPath -Name 'caddy.exe'
$ecosystem = Join-Path $root 'ecosystem.config.cjs'
$caddyfile = Join-Path $root 'Caddyfile'

Write-Host '==> Stopping jgapp-web to release file locks...'
& $pm2 stop jgapp-web | Out-Null

for ($i = 0; $i -lt 40; $i++) {
    $web = & $pm2 jlist | ConvertFrom-Json |
        Where-Object { $_.name -eq 'jgapp-web' } |
        Select-Object -First 1
    if (-not $web -or $web.pm2_env.status -ne 'online') { break }
    Start-Sleep -Milliseconds 500
}

if ($web -and $web.pm2_env.status -eq 'online') {
    Write-Warning "jgapp-web did not stop gracefully; terminating PID $($web.pid)."
    & taskkill /PID $web.pid /T /F 2>$null | Out-Null
}

Write-Host '==> Pulling latest changes...'
& git pull --ff-only --autostash
if ($LASTEXITCODE -ne 0) {
    throw 'git pull failed. Resolve local changes/conflicts, then run deploy.ps1 again.'
}

Write-Host '==> Installing dependencies...'
& $bun install
if ($LASTEXITCODE -ne 0) { throw 'bun install failed.' }

Write-Host '==> Building production assets...'
& $bun run build
if ($LASTEXITCODE -ne 0) { throw 'bun run build failed.' }

Write-Host '==> Validating Caddyfile...'
& $caddy validate --config $caddyfile --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw 'Caddyfile validation failed.' }

Write-Host '==> Reloading Caddy...'
& $caddy reload --config $caddyfile --adapter caddyfile
if ($LASTEXITCODE -ne 0) {
    Write-Warning 'Caddy was not running yet; PM2 will start it below.'
}

Write-Host '==> Starting/reloading PM2 ecosystem...'
& $pm2 startOrReload $ecosystem
if ($LASTEXITCODE -ne 0) { throw 'pm2 startOrReload failed.' }

& $pm2 save | Out-Null
Write-Host '==> Deploy complete. Current PM2 status:'
& $pm2 list
