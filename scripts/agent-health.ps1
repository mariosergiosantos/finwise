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

# Required entrypoints
if (-not (Test-Path -LiteralPath "AGENTS.md")) {
  Add-Issue "AGENTS.md is missing."
}

if (-not (Test-Path -LiteralPath "CLAUDE.md")) {
  Add-Issue "CLAUDE.md is missing."
}

$expectedSkills = @(
  ".agents\skills\react-query-hooks\SKILL.md",
  ".agents\skills\page-development\SKILL.md",
  ".agents\skills\testing-workflow\SKILL.md",
  ".agents\skills\security-review\SKILL.md",
  ".agents\skills\operations-quality\SKILL.md"
)
foreach ($skill in $expectedSkills) {
  if (-not (Test-Path -LiteralPath $skill)) {
    Add-Issue "Skill is missing: $skill"
  }
}

if (-not (Test-Path -LiteralPath "src\lib\api.ts")) {
  Add-Issue "src\lib\api.ts is missing; frontend HTTP boundary is unclear."
}

# Required .agents structure
if (-not (Test-Path -LiteralPath ".agents\project\current-state.md")) {
  Add-Warning ".agents\project\current-state.md is missing; project memory is incomplete."
}

if (-not (Test-Path -LiteralPath ".agents\checklists\pre-commit.md")) {
  Add-Warning ".agents\checklists\ is missing or incomplete."
}

if (-not (Test-Path -LiteralPath ".agents\agents\frontend-implementer.md")) {
  Add-Warning ".agents\agents\ is missing or incomplete."
}

# Stale assumptions in top-level files
if (Test-FileContains "AGENTS.md" "VITE_BACKEND_URL|VITE_GROQ_API_KEY|Axios|Supabase") {
  Add-Issue "AGENTS.md contains stale frontend assumptions (old env vars, Axios, or Supabase)."
}

if (Test-FileContains "README.md" "VITE_BACKEND_URL|VITE_GROQ_API_KEY|Axios|Supabase Auth") {
  Add-Warning "README.md contains older frontend assumptions. Prefer AGENTS.md for agent work."
}

# Data boundary: pages must not call api.* directly
$pageApiCalls = @()
if (Test-Path -LiteralPath "src\pages") {
  $pageApiCalls = Select-String -Path "src\pages\*.tsx" -Pattern "api\." -ErrorAction SilentlyContinue
}
if ($pageApiCalls.Count -gt 0) {
  Add-Issue "Pages call api.* directly. Pages should consume hooks only."
}

# .env must be gitignored
$envIgnored = Test-FileContains ".gitignore" "^\.env$|\.env"
if (-not $envIgnored) {
  Add-Issue ".gitignore does not appear to ignore .env files."
}

# .context should remain archived (no active implementation files)
if (Test-Path -LiteralPath ".context\system.md") {
  Add-Warning ".context\system.md still exists. It should remain archived; move active guidance to .agents\."
}
if (Test-Path -LiteralPath ".context\architecture.md") {
  Add-Warning ".context\architecture.md still exists. It should remain archived; move active guidance to .agents\."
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
