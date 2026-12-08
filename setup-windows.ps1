# FAZER / CloudPlay v0.7.0 — Windows Setup & Launch Helper
$ErrorActionPreference = "Stop"

Write-Host "Checking prerequisites for CloudPlay Desktop (Tauri 2.0 + Rust)..." -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 20+ is required. Install from https://nodejs.org"
  exit 1
}

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  Write-Host ""
  Write-Host "Rust (cargo) is not installed or not in PATH yet." -ForegroundColor Yellow
  Write-Host "Option A — Install Rust now via winget:" -ForegroundColor White
  Write-Host "  winget install Rustlang.Rustup" -ForegroundColor Green
  Write-Host "  winget install Microsoft.VisualStudio.2022.BuildTools --override '--quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended'" -ForegroundColor Green
  Write-Host "  (Then close and reopen your terminal and run 'npm run tauri dev')" -ForegroundColor Gray
  Write-Host ""
  Write-Host "Option B — Run immediately in your browser without Rust:" -ForegroundColor White
  Write-Host "  cd cloudplay\source && npm install && npm run dev" -ForegroundColor Green
  Write-Host "  Then open http://localhost:1420" -ForegroundColor Gray
  Write-Host ""
  Write-Host "Option C — Build Windows .msi/.exe in GitHub Actions (zero local Rust setup):" -ForegroundColor White
  Write-Host "  Push this repo to GitHub and push tag v0.7.0." -ForegroundColor Green
  exit 0
}

Set-Location "$PSScriptRoot\cloudplay\source"
npm install
npm run tauri dev
