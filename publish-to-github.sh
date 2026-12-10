#!/usr/bin/env bash
set -euo pipefail

git init
git add .
git commit -m "FAZER / CloudPlay v0.8.0 — Windows & macOS Universal Desktop + Mobile UI"
gh repo create cloudplay-desktop --private --source=. --push
git tag v0.8.0
git push origin v0.8.0
echo "GitHub Actions is now building Windows (.msi/.exe) and macOS Universal (.dmg) installers!"
