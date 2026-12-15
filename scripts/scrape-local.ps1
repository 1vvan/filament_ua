# Парсинг магазинів, які не пускають сервери GitHub (localOnly у shops.ts).
# Запускається з українського IP (ваш комп'ютер) і пише в ту саму базу Turso.
# Наступний запуск GitHub Actions підхопить ці дані й опублікує на сайті.
#
# Потрібен файл .env у корені проєкту:
#   TURSO_DATABASE_URL=libsql://...
#   TURSO_AUTH_TOKEN=...

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { throw "Немає файлу $envFile з TURSO_DATABASE_URL і TURSO_AUTH_TOKEN" }
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.*)\s*$') { Set-Item -Path "env:$($matches[1])" -Value $matches[2] }
}
if (-not $env:TURSO_DATABASE_URL) { throw 'TURSO_DATABASE_URL порожній у .env' }

$log = Join-Path $root 'data\scrape-local.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
"=== $(Get-Date -Format s) ===" | Out-File -Append -Encoding utf8 $log
npm run scrape:local *>&1 | Out-File -Append -Encoding utf8 $log
