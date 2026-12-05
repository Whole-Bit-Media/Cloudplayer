#!/usr/bin/env bash
set -euo pipefail

git init
git add .
git commit -m "CloudPlay v0.4 — Tauri 2.0 desktop player, Rust loopback proxy, 3D visualizers"
gh repo create cloudplay-desktop --public --source=. --push
git tag v0.4.0
git push origin v0.4.0
echo "GitHub Actions is now building Windows (.msi/.exe) and macOS (.dmg) installers!"
