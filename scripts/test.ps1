param([switch]$Coverage)

$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

function Invoke-Compose {
    & docker compose --project-directory $projectRoot -f (Join-Path $projectRoot 'compose.yaml') -p datashare @args
    if ($LASTEXITCODE -ne 0) { throw 'La vérification a échoué.' }
}

Invoke-Compose up -d database seaweedfs
Invoke-Compose run --rm php php bin/console doctrine:database:create --env=test --if-not-exists
Invoke-Compose run --rm php php bin/console doctrine:migrations:migrate --env=test --no-interaction
if ($Coverage) {
    Invoke-Compose run --rm php php -d pcov.enabled=1 -d pcov.directory=/app/src bin/phpunit --log-junit coverage/phpunit.xml --coverage-text --coverage-html coverage --coverage-clover coverage/clover.xml
    Invoke-Compose run --rm php php bin/check-coverage.php
    Invoke-Compose run --rm --no-deps frontend npm run test:coverage
} else {
    Invoke-Compose run --rm php php bin/phpunit --log-junit coverage/phpunit.xml
    Invoke-Compose run --rm --no-deps frontend npm test
}
Invoke-Compose run --rm --no-deps frontend npm run build
Invoke-Compose run --rm --no-deps frontend npm run check:budget
Invoke-Compose run --rm --no-deps frontend npm run lint
