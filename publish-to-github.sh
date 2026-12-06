#!/usr/bin/env bash
set -euo pipefail

git init
git add .
git commit -m "CloudPlay v0.5.0 — 5 Math/Chaos 3D Journey Visualizers, IndexedDB Local Persistence"
gh repo create cloudplay-desktop --public --source=. --push
git tag v0.5.0
git push origin v0.5.0
echo "GitHub Actions is now building Windows (.msi/.exe) installers!"
