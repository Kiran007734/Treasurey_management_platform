param([string]$DockerExe = "docker", [string]$RedisServerExe)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
$node = (Get-Command node).Source
$stateDir = Join-Path $env:LOCALAPPDATA "FlowTreasuryLocal"
New-Item -ItemType Directory -Force $stateDir | Out-Null
function Start-FlowProcess($name) {
    $marker = Join-Path $stateDir "$name.pid"
    if (Test-Path $marker) {
        $prior = Get-CimInstance Win32_Process -Filter ("ProcessId=" + [int](Get-Content $marker))
        if ($prior -and $prior.CommandLine -like "*scripts/local-runtime.mjs $name*") { return }
    }
    $p = Start-Process $node -ArgumentList @("scripts/local-runtime.mjs",$name) -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir "$name.out.log") -RedirectStandardError (Join-Path $stateDir "$name.err.log")
    $p.Id | Set-Content $marker
    Start-Sleep -Seconds 1
    if ($p.HasExited) { throw "FLOW $name exited during startup. Inspect its local log." }
}
$pg = @(Get-Service -Name 'postgresql-*' -ErrorAction SilentlyContinue)
if ($pg.Count -eq 1 -and $pg[0].Status -ne "Running") { Start-Service $pg[0].Name }
if (!(Test-Path ".next/standalone/server.js")) { npm run build; if ($LASTEXITCODE) { throw "Build failed" } }
Start-FlowProcess mail
$docker = Get-Command $DockerExe -ErrorAction SilentlyContinue
$nativeStore = Test-Path (Join-Path $stateDir "bin/s3proxy.jar")
$garnet = Join-Path $stateDir "bin/garnet/net10.0/GarnetServer.exe"
if (!$RedisServerExe -and (Test-Path $garnet)) { $RedisServerExe = $garnet }
if (!$RedisServerExe -and (Test-Path "$env:ProgramFiles/Memurai/memurai.exe")) {
    $RedisServerExe = "$env:ProgramFiles/Memurai/memurai.exe"
}
if ($RedisServerExe) {
    $env:REDIS_SERVER_BIN = (Resolve-Path -LiteralPath $RedisServerExe).Path
    if (!(Get-NetTCPConnection -State Listen -LocalPort 6379 -ErrorAction SilentlyContinue)) { Start-FlowProcess redis-server }
}
if ($docker -and (!$nativeStore -or !$RedisServerExe)) {
    $env:FLOW_DOCKER_EXE = $docker.Source
    $env:FLOW_COMPOSE_SERVICES = if ($nativeStore) { "redis" } elseif ($RedisServerExe) { "storage" } else { "redis storage" }
    & $node scripts/local-runtime.mjs compose
    if ($LASTEXITCODE) { Write-Warning "Local Docker services unavailable" }
}
if ($nativeStore) {
    Start-FlowProcess s3proxy
}
Start-FlowProcess web
for ($i=0; $i -lt 10; $i++) {
    & $node scripts/local-runtime.mjs redis
    if (!$LASTEXITCODE) { break }
    Start-Sleep -Seconds 1
}
$redisReady = $LASTEXITCODE -eq 0
if ($redisReady) { Start-FlowProcess worker }
for ($i=0; $i -lt 10; $i++) {
    & $node scripts/local-runtime.mjs storage
    if (!$LASTEXITCODE) { break }
    Start-Sleep -Seconds 1
}
$storageReady = $LASTEXITCODE -eq 0
if (!$redisReady -or !$storageReady) { throw "FLOW web started with incomplete dependencies. Check Redis 7 on 6379 and local S3 on 9000." }
for ($i=0; $i -lt 20; $i++) {
    try {
        if ((Invoke-RestMethod http://localhost:3000/api/health/readiness).data.ready) { Write-Output "FLOW ready at http://localhost:3000"; return }
    } catch {}
    Start-Sleep -Seconds 2
}
throw "FLOW readiness did not pass."
