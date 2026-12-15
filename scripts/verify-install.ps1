$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$checkRoot = Join-Path ([IO.Path]::GetTempPath()) ('datashare-install-' + [guid]::NewGuid().ToString('N'))
$projectName = 'datashare-install-check-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
New-Item -ItemType Directory -Path $checkRoot | Out-Null
$files = & git -C $projectRoot ls-files --cached --others --exclude-standard
if ($LASTEXITCODE -ne 0) { throw 'Inventaire Git impossible.' }
foreach ($file in $files) {
    if ($file -match '(^|/)(Docorga|AGENTS\.md|agents\.md)(/|$)' -or $file -match '(^|/)\.env$') {
        continue
    }
    $source = Join-Path $projectRoot $file
    if (!(Test-Path -LiteralPath $source -PathType Leaf)) { continue }
    $destination = Join-Path $checkRoot $file
    New-Item -ItemType Directory -Force (Split-Path $destination) | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination
}
$template = [IO.File]::ReadAllText((Join-Path $checkRoot '.env.example'))
$template = $template.Replace('8088', '18088').Replace('5058', '15058')
foreach ($placeholder in @('replace-with-a-local-password', 'replace-with-another-local-password', 'replace-with-a-random-secret', 'replace-with-a-jwt-passphrase')) {
    $template = $template.Replace($placeholder, [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))
}
[IO.File]::WriteAllText((Join-Path $checkRoot '.env'), $template, [Text.UTF8Encoding]::new($false))
$passed = $false
try {
    & (Join-Path $checkRoot 'scripts\setup.ps1') -ProjectName $projectName
    $health = Invoke-RestMethod 'http://localhost:18088/api/health'
    if ($health.status -ne 'ok') { throw 'La base ne répond pas.' }
    $swagger = Invoke-RestMethod 'http://localhost:18088/api/docs.jsonopenapi'
    if (!$swagger.paths.'/api/shares/{token}/download') { throw 'Contrat incomplet.' }
    $account = @{ email = 'installation@example.test'; password = [guid]::NewGuid().ToString('N') } | ConvertTo-Json
    Invoke-RestMethod 'http://localhost:18088/api/auth/register' -Method Post -ContentType application/json -Body $account | Out-Null
    $login = Invoke-RestMethod 'http://localhost:18088/api/auth/login' -Method Post -ContentType application/json -Body $account
    if (!$login.accessToken) { throw 'Connexion impossible.' }
    $passed = $true
} finally {
    & docker compose --project-directory $checkRoot -p $projectName down
    $report = @{
        checkedAt = (Get-Date).ToUniversalTime().ToString('o')
        passed = $passed
        method = 'Export des fichiers suivis et non ignorés vers un répertoire vierge, sans secrets ni dépendances locales'
        checks = @('setup', 'migrations', 'database health', 'OpenAPI', 'registration', 'login')
        project = $projectName
        volumesRemoved = $false
    } | ConvertTo-Json
    $report | Set-Content -Encoding utf8 (Join-Path $projectRoot 'doc\quality\installation.json')
}
Write-Host 'Installation isolée validée. Les conteneurs de vérification ont été arrêtés.'
