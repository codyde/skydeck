#!/bin/bash
# Builds the Mac helper into ~/Library/Application Support/Skydeck/Skydeck.app. SKYDECK_SIGN names a signing identity:
# with one, macOS keeps the microphone permission across builds; without, the app is signed for this Mac only.
# SKYDECK_TO names another folder to build into.
set -euo pipefail
cd "$(dirname "$0")"
home="${SKYDECK_TO:-$HOME/Library/Application Support/Skydeck}"
app="$home/Skydeck.app"
mkdir -p "$home" && chmod 700 "$home"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/Skydeck.app/Contents/MacOS"
# For Apple silicon and Intel alike.
for arch in arm64 x86_64; do
	swiftc -O -swift-version 5 -target "$arch-apple-macosx14.0" -o "$work/$arch" *.swift
done
lipo -create "$work/arm64" "$work/x86_64" -output "$work/Skydeck.app/Contents/MacOS/Skydeck"
cp Info.plist "$work/Skydeck.app/Contents/Info.plist"
timestamp=--timestamp
[ "${SKYDECK_SIGN:--}" = "-" ] && timestamp=--timestamp=none
codesign --force "$timestamp" --options runtime --entitlements entitlements.plist --sign "${SKYDECK_SIGN:--}" "$work/Skydeck.app"
[ -n "${SKYDECK_TO:-}" ] || pkill -x Skydeck 2>/dev/null || true
rm -rf "$app"
mv "$work/Skydeck.app" "$app"
echo "Built $app"
