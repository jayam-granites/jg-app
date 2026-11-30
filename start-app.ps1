$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$root = $PSScriptRoot
Set-Location -LiteralPath $root

$env:PM2_HOME = Join-Path $env:LOCALAPPDATA 'jg-app\pm2'
$env:PATH = "$(Join-Path $env:USERPROFILE '.bun\bin');$(Join-Path $env:APPDATA 'npm');$env:PATH"

New-Item -ItemType Directory -Force -Path (Join-Path $root 'logs') | Out-Null
New-Item -ItemType Directory -Force -Path $env:PM2_HOME | Out-Null

$pm2Command = Get-Command pm2.cmd -ErrorAction SilentlyContinue
if (-not $pm2Command) {
    throw 'pm2 was not found. Install it with: npm install -g pm2'
}
$pm2 = $pm2Command.Source
$ecosystem = Join-Path $root 'ecosystem.config.cjs'

Write-Host '==> Starting/reloading PM2 ecosystem...'
& $pm2 ping | Out-Null
# startOrReload is sufficient and works even when no saved PM2 dump exists.
& $pm2 startOrReload $ecosystem
if ($LASTEXITCODE -ne 0) { throw 'pm2 startOrReload failed.' }
& $pm2 save | Out-Null

Write-Host '==> Waiting for Caddy on port 80 (30s timeout)...'
$deadline = (Get-Date).AddSeconds(30)
$responding = $false

do {
    foreach ($url in @('http://localhost', 'http://127.0.0.1')) {
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200) {
                $responding = $true
                break
            }
        } catch {
            # App is not ready yet.
        }
    }
    if ($responding) { break }
    Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

if (-not $responding) {
    throw 'The app did not return HTTP 200 on port 80 within 30 seconds.'
}

$browserUrl = 'http://jgapp.local'
try {
    $aliasResponse = Invoke-WebRequest -Uri $browserUrl -UseBasicParsing -TimeoutSec 3
    if ($aliasResponse.StatusCode -ne 200) { throw 'Non-200 response' }
} catch {
    $browserUrl = 'http://localhost'
}

Write-Host "==> Opening $browserUrl in the default browser..."
Start-Process $browserUrl
