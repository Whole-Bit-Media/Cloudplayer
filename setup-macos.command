#!/usr/bin/env bash
# FAZER / CloudPlay v0.8.0 — macOS Setup & Launch Helper (Apple Silicon & Intel)
set -euo pipefail

cd "$(dirname "$0")"
echo "Checking prerequisites for FAZER Desktop on macOS (Tauri 2.0 + Rust)..."

if ! xcode-select -p >/dev/null 2>&1; then
  echo "Installing Xcode Command Line Tools..."
  xcode-select --install
  echo "Re-run this script after Xcode Command Line Tools finish installing."
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required. Install from https://nodejs.org or run: brew install node"
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "Rust (cargo) is not installed yet."
  echo "Install Rust via:"
  echo "  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
  echo "Then reopen Terminal and run: cd cloudplay/source && npm install && npm run tauri dev"
  exit 0
fi

cd cloudplay/source
npm install
npm run tauri dev
