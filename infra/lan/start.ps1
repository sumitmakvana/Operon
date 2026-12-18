<#
.SYNOPSIS  Start the Operon LAN stack (project operon-lan) and print the URL for other devices.
.PARAMETER OpenFirewall  Also create the Windows Firewall rule (needs an elevated PowerShell).
.PARAMETER NoBuild       Skip image builds (reuse existing images).
#>
param([switch]$OpenFirewall, [switch]$NoBuild)
. "$PSScriptRoot\lan-common.ps1"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'docker not found. Install/start Docker Desktop first.' }
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker daemon is not running. Start Docker Desktop and retry.' }

$cfg = Get-LanConfig
Set-LanProcessEnv $cfg
$dump = Join-Path $LanDir $cfg.DUMP_FILE
if (-not (Test-Path $dump)) { throw "Seed dump not found: $dump (set DUMP_FILE in .env.lan)" }

$app = "http://$($cfg.LAN_IP):$($cfg.APP_PORT)"
$api = "http://$($cfg.LAN_IP):$($cfg.API_PORT)"
Write-Host "LAN IP: $($cfg.LAN_IP)" -ForegroundColor Cyan

# Refuse to start if another process owns one of our ports (our own containers are fine).
$running = docker ps --filter "label=com.docker.compose.project=$Project" --format '{{.ID}}'
if (-not $running) {
    foreach ($p in $cfg.APP_PORT, $cfg.API_PORT) {
        if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) {
            throw "Port $p is already in use on this PC. Change the ports in .env.lan."
        }
    }
}

Invoke-Compose config -q
Write-Host 'Compose config OK.' -ForegroundColor Green

$build = @(if (-not $NoBuild) { '--build' })

# 1) Database first.
Invoke-Compose up -d --wait @build postgres
$marker = "select to_regclass('public.profiles') is not null"
if ((Invoke-PgScalar $marker) -ne 't') {
    Write-Host 'First run: restoring the seed dump into the operon-lan volume (a minute or so)...' -ForegroundColor Yellow
    # Non-fatal warnings (existing extensions/schemas) are expected; success is verified below.
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    # The dump is a PG17 archive; the server is PG16, so restore with a throwaway PG17 client on the stack network.
    $dumpFull = (Resolve-Path $dump).Path
    $env:PGPASSWORD = $cfg.POSTGRES_PASSWORD
    docker run --rm --network "${Project}_default" -e PGPASSWORD -v "${dumpFull}:/seed.dump:ro" `
        postgres:17-bookworm pg_restore -h postgres -U $cfg.POSTGRES_USER -d $cfg.POSTGRES_DB --no-owner /seed.dump 2>&1 | Select-Object -Last 8
    $ErrorActionPreference = $prev
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    if ((Invoke-PgScalar $marker) -ne 't') { throw 'Seed restore failed (public.profiles missing). Run stop.ps1 -Purge and retry.' }
}
# The dump predates the realtime outbox; apply the newer migrations (no-ops where already present).
if ((Invoke-PgScalar "select to_regclass('realtime.outbox') is not null") -ne 't') {
    Write-Host 'Applying post-dump migrations (realtime outbox)...' -ForegroundColor Yellow
    $migDir = Join-Path (Split-Path (Split-Path $LanDir -Parent) -Parent) 'supabase\migrations'
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'  # psql NOTICEs arrive on stderr
    foreach ($f in Get-ChildItem $migDir -Filter '2026103*.sql' | Sort-Object Name) {
        Get-Content -Raw $f.FullName | docker compose -p $Project --project-directory $LanDir --env-file $EnvFile -f "$LanDir\docker-compose.yml" `
            exec -T postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -q' 2>&1 | Out-Null
    }
    $ErrorActionPreference = $prev
    if ((Invoke-PgScalar "select to_regclass('realtime.outbox') is not null") -ne 't') { Write-Warning 'realtime.outbox still missing; live updates will fall back to REST.' }
}

# 2) In-app sign-in tables, then copy the sign-in details of the people in the seed data.
if ((Invoke-PgScalar "select to_regclass('auth.credentials') is not null") -ne 't') {
    Write-Host 'Applying the in-app sign-in migration...' -ForegroundColor Yellow
    $migFile = Join-Path (Split-Path (Split-Path $LanDir -Parent) -Parent) 'supabase\migrations\20261217000000_in_app_auth.sql'
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    Get-Content -Raw $migFile | docker compose -p $Project --project-directory $LanDir --env-file $EnvFile -f "$LanDir\docker-compose.yml" `
        exec -T postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -q -v ON_ERROR_STOP=1' 2>&1 | Out-Null
    $ErrorActionPreference = $prev
    if ((Invoke-PgScalar "select to_regclass('auth.credentials') is not null") -ne 't') { throw 'Sign-in migration failed.' }
}
Invoke-Compose up -d --wait @build
if ((Invoke-PgScalar "select count(*) from auth.credentials") -eq '0') {
    Write-Host 'Copying the existing sign-in details (passwords stay the same)...' -ForegroundColor Yellow
    $repo = (Resolve-Path (Join-Path $LanDir '..\..')).Path
    $env:DATABASE_URL = "postgresql://$([uri]::EscapeDataString($cfg.POSTGRES_USER)):$([uri]::EscapeDataString($cfg.POSTGRES_PASSWORD))@postgres:5432/$($cfg.POSTGRES_DB)"
    docker run --rm --network "${Project}_default" -e DATABASE_URL -v "${repo}:/w:ro" -w /w node:22-bookworm-slim `
        node scripts/auth/import-keycloak-users.mjs --execute 2>&1 | Select-Object -Last 6
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}

# 3) Firewall.
if ($OpenFirewall) {
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $admin) { Write-Warning 'Not elevated: re-run start.ps1 -OpenFirewall from an Administrator PowerShell.' }
    elseif (-not (Test-FirewallRule)) {
        New-NetFirewallRule -DisplayName $FirewallRuleName -Direction Inbound -Action Allow -Protocol TCP `
            -LocalPort $cfg.APP_PORT, $cfg.API_PORT -Profile Private | Out-Null
        Write-Host 'Firewall rule "Operon LAN" created (Private networks, TCP).' -ForegroundColor Green
    }
}
if (-not (Test-FirewallRule)) {
    Write-Warning 'No firewall rule yet: other devices will be blocked. Run as Administrator: .\start.ps1 -OpenFirewall (see README.md)'
}

Write-Host ''
Write-Host 'Operon is up. Open from any device on this Wi-Fi:' -ForegroundColor Green
Write-Host "  $app" -ForegroundColor Green
Write-Host '  (use the IP URL on this PC too, not localhost)'
