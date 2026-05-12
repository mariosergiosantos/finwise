$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$issues = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]

function Add-Issue($message) {
  $issues.Add($message) | Out-Null
}

function Add-Warning($message) {
  $warnings.Add($message) | Out-Null
}

function Test-FileContains($path, $pattern) {
  $fullPath = Join-Path $root $path
  if (-not (Test-Path -LiteralPath $fullPath)) {
    return $false
  }
  return Select-String -LiteralPath $fullPath -Pattern $pattern -Quiet
}

Set-Location $root

if (-not (Test-Path -LiteralPath "AGENTS.md")) {
  Add-Issue "AGENTS.md is missing."
}

if (-not (Test-Path -LiteralPath ".agents\skills\finwise-frontend\SKILL.md")) {
  Add-Issue "Local skill .agents\skills\finwise-frontend is missing."
}

if (-not (Test-Path -LiteralPath "src\lib\api.ts")) {
  Add-Issue "src\lib\api.ts is missing; frontend HTTP boundary is unclear."
}

if (Test-FileContains "README.md" "VITE_BACKEND_URL|VITE_GROQ_API_KEY|Axios|Supabase Auth") {
  Add-Warning "README.md contains older frontend assumptions. Prefer AGENTS.md and the finwise-frontend skill for agent work."
}

if (Test-FileContains ".context\system.md" "VITE_BACKEND_URL|Supabase|supabase") {
  Add-Warning ".context/system.md appears to contain historical or stale integration guidance."
}

if (Test-FileContains ".context\architecture.md" "Supabase|VITE_BACKEND_URL|axios") {
  Add-Warning ".context/architecture.md may contain historical or stale integration guidance."
}

if (Test-FileContains "AGENTS.md" "VITE_BACKEND_URL|VITE_GROQ_API_KEY|Axios") {
  Add-Issue "AGENTS.md contains stale frontend environment or data-fetching guidance."
}

$pageApiCalls = @()
if (Test-Path -LiteralPath "src\pages") {
  $pageApiCalls = Select-String -Path "src\pages\*.tsx" -Pattern "api\." -ErrorAction SilentlyContinue
}
if ($pageApiCalls.Count -gt 0) {
  Add-Issue "Pages call api.* directly. Pages should consume hooks only."
}

$envIgnored = Test-FileContains ".gitignore" "^\.env$|\.env"
if (-not $envIgnored) {
  Add-Issue ".gitignore does not appear to ignore .env files."
}

Write-Host "FinWise agent health"
Write-Host "Root: $root"
Write-Host ""

if ($issues.Count -eq 0 -and $warnings.Count -eq 0) {
  Write-Host "OK: no agent-context issues detected."
  exit 0
}

if ($issues.Count -gt 0) {
  Write-Host "Issues:"
  foreach ($issue in $issues) {
    Write-Host " - $issue"
  }
  Write-Host ""
}

if ($warnings.Count -gt 0) {
  Write-Host "Warnings:"
  foreach ($warning in $warnings) {
    Write-Host " - $warning"
  }
  Write-Host ""
}

if ($issues.Count -gt 0) {
  exit 1
}

exit 0
