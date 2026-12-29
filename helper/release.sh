#!/bin/bash
# Builds the Mac helper for a release: signed, notarized by Apple, stapled, zipped into helper/dist/, and its SHA-256
# written to helper-app.ts. Publishing is a step of its own (printed at the end). SKYDECK_SIGN names the Developer ID
# identity; the notary sign-in is the keychain profile "skydeck" (`xcrun notarytool store-credentials skydeck`).
set -euo pipefail
cd "$(dirname "$0")"
: "${SKYDECK_SIGN:?name a Developer ID Application identity}"
profile="${SKYDECK_NOTARY:-skydeck}"
version="$(plutil -extract CFBundleShortVersionString raw -o - Info.plist)"
rm -rf dist && mkdir dist
SKYDECK_TO="$PWD/dist" ./build.sh
app="dist/Skydeck.app"
ditto -c -k --keepParent "$app" dist/notary.zip
xcrun notarytool submit dist/notary.zip --keychain-profile "$profile" --wait | tee dist/notary.txt
grep -q "status: Accepted" dist/notary.txt || { echo "Apple didn't accept it"; exit 1; }
xcrun stapler staple "$app"
spctl --assess --type execute -vv "$app"
rm dist/notary.zip
zip="dist/Skydeck-$version.zip"
ditto -c -k --keepParent "$app" "$zip"
sum="$(shasum -a 256 "$zip" | cut -d' ' -f1)"
sed -i '' -e "s/^	version: \".*\",/	version: \"$version\",/" -e "s/^	sha256: \".*\",/	sha256: \"$sum\",/" ../helper-app.ts
echo "Ready: helper/$zip ($sum)"
echo "Publish: gh release create helper-v$version helper/$zip --title \"Mac helper $version\""
