$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$project = 'datamine-smoke-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$password = [guid]::NewGuid().ToString('N')
$previousHash = $env:DATAMINE_API_PASSWORD_HASH
$previousScope = $env:DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS
$previousPassword = $env:DATAMINE_SMOKE_PASSWORD
$compose = @('compose', '-p', $project, '-f', (Join-Path $repo 'deploy/compose.core.yml'))

try {
  $env:DATAMINE_SMOKE_PASSWORD = $password
  Push-Location (Join-Path $repo '../DeepOSINT-be')
  try {
    $env:DATAMINE_API_PASSWORD_HASH = & .venv/Scripts/python.exe -c "import os; from api.config import password_hash; print(password_hash(os.environ['DATAMINE_SMOKE_PASSWORD']))"
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the disposable operator credential.' }
  } finally { Pop-Location }
  $env:DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS = '["https://example.com"]'
  docker @compose up -d --build --wait --wait-timeout 60
  if ($LASTEXITCODE -ne 0) {
    docker @compose logs --tail 30
    throw 'Core Compose failed to start.'
  }

  $base = 'http://127.0.0.1:3000'
  $frontend = Invoke-WebRequest -Uri "$base/planner"
  if ($frontend.Content -notmatch 'DataMine AI') { throw 'Frontend shell check failed.' }
  $session = Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method Post -ContentType 'application/json' -Body (@{ password = $password } | ConvertTo-Json -Compress)
  $auth = @{ Authorization = "Bearer $($session.access_token)" }
  $health = Invoke-RestMethod -Uri "$base/api/v1/health" -Headers $auth
  if ($health.status -ne 'ready') { throw 'Backend health through frontend proxy failed.' }
  $spec = '{"seeds":["https://example.com/"],"authorized_origins":["https://example.com"],"provider":"http","max_pages":1,"max_retries":0}'
  $verified = Invoke-RestMethod -Uri "$base/api/v1/jobs/validate" -Method Post -Headers $auth -ContentType 'application/json' -Body $spec
  if (-not $verified.valid) { throw 'Gateway declined the structured crawl plan.' }
  $job = Invoke-RestMethod -Uri "$base/api/v1/jobs" -Method Post -Headers $auth -ContentType 'application/json' -Body $spec
  $run = "$base/api/v1/jobs/$($job.id)"
  $null = Invoke-RestMethod -Uri "$run/start" -Method Post -Headers $auth
  $stop = (Get-Date).AddSeconds(30)
  do {
    Start-Sleep -Milliseconds 800
    $current = Invoke-RestMethod -Uri $run -Headers $auth
  } while ($current.state -in @('pending', 'running') -and (Get-Date) -lt $stop)
  if ($current.state -ne 'completed') { throw "Unexpected job state $($current.state)." }
  $result = Invoke-RestMethod -Uri "${run}/results?limit=1" -Headers $auth
  if ($result.items[0].title -ne 'Example Domain') { throw 'Unexpected crawl title.' }
  $export = Invoke-WebRequest -Uri "$run/export" -Headers $auth
  if ($export.Content -notmatch 'Example Domain') { throw 'Invalid export.' }
  docker @compose stop backend
  if ($LASTEXITCODE -ne 0) { throw 'Could not stop the disposable gateway.' }
  $disconnected = Invoke-WebRequest -Uri "$base/api/v1/health" -Headers $auth -SkipHttpErrorCheck
  if ($disconnected.StatusCode -notin @(502, 503, 504)) { throw "Unexpected HTTP $($disconnected.StatusCode) while the gateway was stopped." }
  docker @compose up -d --wait --wait-timeout 45 backend
  if ($LASTEXITCODE -ne 0) { throw 'Could not restart the disposable gateway.' }
  $expired = Invoke-WebRequest -Uri $run -Headers $auth -SkipHttpErrorCheck
  if ($expired.StatusCode -ne 401) { throw 'Expected the old session to expire on restart.' }
  $replacement = Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method Post -ContentType 'application/json' -Body (@{ password = $password } | ConvertTo-Json -Compress)
  $persisted = Invoke-RestMethod -Uri $run -Headers @{ Authorization = "Bearer $($replacement.access_token)" }
  if ($persisted.state -ne 'completed') { throw 'Expected the completed job to survive the gateway restart.' }
  Write-Output 'Compose verified SPA routing, auth, engine readiness, real crawl, pagination, JSON export and gateway restart with session expiration and durable results.'
} finally {
  if ($env:DATAMINE_API_PASSWORD_HASH) { docker @compose down --volumes }
  $env:DATAMINE_API_PASSWORD_HASH = $previousHash
  $env:DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS = $previousScope
  $env:DATAMINE_SMOKE_PASSWORD = $previousPassword
}
