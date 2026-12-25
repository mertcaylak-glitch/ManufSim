#!/usr/bin/env bash
# Builds the web app, compiles the native launcher and assembles ../ManufSim.app.
# Usage: npm run build          (or: bash scripts/build-app.sh)
set -euo pipefail
cd "$(dirname "$0")/.."

# APP=<path> builds into a copy, e.g. while the app is running
APP="${APP:-../ManufSim.app}"
WEB="$APP/Contents/Resources/web"

echo "▸ Type check & tests"
npx tsc --noEmit
npx vitest run --reporter=dot

echo "▸ Web build"
npx vite build

echo "▸ Native launcher (universal arm64 + x86_64)"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -parse-as-library -target "$arch-apple-macos11.0" -framework Cocoa -framework WebKit \
    macos/launcher.swift -o "$TMP/ManufSim-$arch"
done
lipo -create "$TMP/ManufSim-arm64" "$TMP/ManufSim-x86_64" -output "$APP/Contents/MacOS/ManufSim"
cp macos/Info.plist "$APP/Contents/Info.plist"

echo "▸ Copy web build (old hashed bundles are removed)"
rm -rf "$WEB"
mkdir -p "$WEB"
cp -R dist/. "$WEB/"

echo "▸ Sign (ad hoc) & verify"
xattr -cr "$APP"
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
echo "✓ Built $(cd "$APP" && pwd)"
