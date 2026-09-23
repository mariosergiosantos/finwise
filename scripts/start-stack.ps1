#!/usr/bin/env pwsh
# Sobe (ou derruba) a stack completa do monorepo financas com Podman Compose.
#
# Modelo de runtime (ver docs/stack-runtime.md):
#   1. Infra compartilhada (Postgres + Redis + Nginx gateway) em docker/docker-compose.yml
#   2. Cada microservico / frontend no seu proprio docker-compose.yml, ligado a rede finwise_net
#
# Uso:
#   .\scripts\start-stack.ps1            # sobe tudo em background (sem rebuild)
#   .\scripts\start-stack.ps1 -Build     # forca rebuild das imagens ao subir
#   .\scripts\start-stack.ps1 -Down      # derruba tudo na ordem inversa

[CmdletBinding()]
param(
    [switch]$Build,
    [switch]$Down
)

$ErrorActionPreference = 'Stop'

# Raiz do monorepo = pasta pai deste script. Todos os paths abaixo sao relativos a ela.
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$Infra = 'docker/docker-compose.yml'

# Ordem de subida respeita as dependencias logicas entre os servicos.
# (auth e billing primeiro; ai antes do core; frontend por ultimo.)
$Services = @(
    'auth-service',
    'billing-service',
    'notification-service',
    'ai-service',
    'core-finance-service',
    'wealth-service',
    'admin-service',
    'finwise-hub',
    'admin-hub'
)

function Wait-Healthy {
    param([string]$Container, [int]$TimeoutSec = 120)

    Write-Host "  aguardando $Container ficar saudavel" -NoNewline
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        $status = & podman inspect --format '{{.State.Health.Status}}' $Container 2>$null
        if ($status -eq 'healthy') { Write-Host " ok"; return }
        Write-Host '.' -NoNewline
        Start-Sleep -Seconds 2
    }
    throw "Timeout aguardando $Container ficar saudavel (ultimo status: '$status')"
}

if ($Down) {
    Write-Host '== Derrubando aplicacoes =='
    foreach ($svc in ($Services[($Services.Count - 1)..0])) {
        Write-Host "-- $svc"
        & podman compose -f "$svc/docker-compose.yml" down
    }
    Write-Host '== Derrubando infra =='
    & podman compose -f $Infra down
    Write-Host 'Stack derrubada.'
    return
}

$extra = @()
if ($Build) { $extra += '--build' }

Write-Host "== Subindo infra ($Infra) =="
& podman compose -f $Infra up -d @extra
if ($LASTEXITCODE -ne 0) { throw "Falha ao subir a infra ($Infra)" }

Wait-Healthy -Container 'financas-postgres'
Wait-Healthy -Container 'financas-redis'

foreach ($svc in $Services) {
    Write-Host "== Subindo $svc =="
    & podman compose -f "$svc/docker-compose.yml" up -d @extra
    if ($LASTEXITCODE -ne 0) { throw "Falha ao subir $svc" }
}

Write-Host ''
Write-Host 'Stack no ar:'
Write-Host '  Gateway API : http://localhost:9000'
Write-Host '  Frontend    : http://localhost:8080'
Write-Host '  Health checks por servico em docs/stack-runtime.md'
