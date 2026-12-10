#!/usr/bin/env bash
set -euo pipefail

git init
git add .
git commit -m "FAZER / CloudPlay v0.7.0 — Live Jams, AI Safety, Furnishable 3D Proxy Room, Auditions & Dossier"
gh repo create cloudplay-desktop --private --source=. --push
git tag v0.7.0
git push origin v0.7.0
echo "GitHub Actions is now building Windows (.msi/.exe) installers!"
