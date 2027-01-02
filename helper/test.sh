#!/bin/bash
# Checks what of the Mac helper can be checked without a Mac's microphone or screen.
set -euo pipefail
cd "$(dirname "$0")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
swiftc -swift-version 5 -target "$(uname -m)-apple-macosx14.0" -o "$work/test" test/main.swift Near.swift Glide.swift Grip.swift
"$work/test"
swiftc -typecheck -swift-version 5 -target "$(uname -m)-apple-macosx14.0" ./*.swift
