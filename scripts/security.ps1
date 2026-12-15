$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$outputDirectory = Join-Path $projectRoot 'doc\quality'
New-Item -ItemType Directory -Force $outputDirectory | Out-Null
$composer = & docker compose --project-directory $projectRoot -p datashare exec -T php composer audit --format=json
$composerExit = $LASTEXITCODE
if (!$composer) { throw 'Audit Composer indisponible.' }
$composer | ConvertFrom-Json | Out-Null
$composer | Set-Content -Encoding utf8 (Join-Path $outputDirectory 'composer-audit.json')
$npm = & docker compose --project-directory $projectRoot -p datashare exec -T frontend npm audit --json
$npmExit = $LASTEXITCODE
if (!$npm) { throw 'Audit npm indisponible.' }
$npm | ConvertFrom-Json | Out-Null
$npm | Set-Content -Encoding utf8 (Join-Path $outputDirectory 'npm-audit.json')
if ($composerExit -ne 0 -or $npmExit -ne 0) {
    throw 'Des alertes ou erreurs sont présentes. Consulter doc/quality et SECURITY.md.'
}
Write-Host 'Audits Composer et npm réussis, rapports dans doc/quality.'
