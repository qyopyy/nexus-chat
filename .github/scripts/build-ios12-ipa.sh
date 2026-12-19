#!/bin/bash
# Unsigned iOS 12.0 arm64 IPA (iPhone 5s). No Capacitor — Capacitor 7/8 requires iOS 14+.
set -euo pipefail

ROOT="$(pwd)"
PROJECT_DIR="${1:?project dir}"
SCHEME="${2:?scheme}"
ICON="${3:?icon png}"
BUNDLE_ID="${4:?bundle id}"
DISPLAY_NAME="${5:?display name}"
IPA_NAME="${6:?ipa filename}"

# Paths are relative to the repo root. The script then builds inside the Xcode project,
# so resolve them before changing directory. Otherwise the icon test fails immediately
# and the workflow exits 1 with no log.
case "$PROJECT_DIR" in /*) ;; *) PROJECT_DIR="$ROOT/$PROJECT_DIR" ;; esac
case "$ICON" in /*) ;; *) ICON="$ROOT/$ICON" ;; esac
if [[ ! -d "$PROJECT_DIR" ]]; then
  echo "Project directory not found: $PROJECT_DIR" >&2
  exit 1
fi
if [[ ! -f "$ICON" ]]; then
  echo "App icon not found: $ICON" >&2
  exit 1
fi

cd "$PROJECT_DIR"
# BSD find (macOS runners) has no -quit. Read one match without pipefail + head,
# which can turn a successful find into exit 141.
ICONSET=""
while IFS= read -r dir; do
  ICONSET="$dir"
  break
done < <(find . -path '*/AppIcon.appiconset' -type d)
if [[ -z "$ICONSET" ]]; then
  echo "AppIcon.appiconset not found under $PROJECT_DIR" >&2
  exit 1
fi
echo "Building $SCHEME from $PROJECT_DIR"
echo "Icon: $ICON"
sips -z 120 120 "$ICON" --out "$ICONSET/Icon-120.png" >/dev/null
sips -z 180 180 "$ICON" --out "$ICONSET/Icon-180.png" >/dev/null
sips -z 1024 1024 "$ICON" --out "$ICONSET/Icon-1024.png" >/dev/null

PROJ="$(find . -name '*.xcodeproj' -maxdepth 2 | head -1)"
test -n "$PROJ"
echo "Xcode: $(xcodebuild -version | head -2 | tr '\n' ' ')"

set -o pipefail
ok=0
for attempt in 1 2 3; do
  rm -rf "$PWD/build/${SCHEME}.xcarchive"
  rm -rf "$HOME/Library/Caches/org.swift.swiftpm/artifacts" || true
  if xcodebuild -project "$PROJ" -scheme "$SCHEME" -configuration Release \
    -sdk iphoneos -destination 'generic/platform=iOS' \
    -archivePath "$PWD/build/${SCHEME}.xcarchive" archive \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" DEVELOPMENT_TEAM="" \
    IPHONEOS_DEPLOYMENT_TARGET=12.0 ARCHS=arm64 ONLY_ACTIVE_ARCH=NO \
    MARKETING_VERSION="1.${GITHUB_RUN_NUMBER:-1}" CURRENT_PROJECT_VERSION="${GITHUB_RUN_NUMBER:-1}" \
    | tail -50; then
    ok=1
    break
  fi
  echo "xcodebuild attempt ${attempt} failed"
  sleep $((attempt * 20))
done
test "$ok" = 1

APP="$(find "$PWD/build/${SCHEME}.xcarchive/Products/Applications" -name '*.app' -type d | head -1)"
test -d "$APP"
EXEC="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Info.plist")"
BIN="$APP/$EXEC"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier ${BUNDLE_ID}" "$APP/Info.plist" \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string ${BUNDLE_ID}" "$APP/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName ${DISPLAY_NAME}" "$APP/Info.plist" \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string ${DISPLAY_NAME}" "$APP/Info.plist"
/usr/libexec/PlistBuddy -c 'Set :MinimumOSVersion 12.0' "$APP/Info.plist" \
  || /usr/libexec/PlistBuddy -c 'Add :MinimumOSVersion string 12.0' "$APP/Info.plist"

if ! xcrun vtool -show-build "$BIN" | grep -q 'minos 12.0'; then
  echo "Rewriting Mach-O minimum iOS version to 12.0"
  xcrun vtool -set-build-version ios 12.0 18.0 -replace -output "${BIN}.ios12" "$BIN"
  mv "${BIN}.ios12" "$BIN"
fi

echo "MinimumOSVersion=$(/usr/libexec/PlistBuddy -c 'Print :MinimumOSVersion' "$APP/Info.plist")"
/usr/libexec/PlistBuddy -c 'Print :MinimumOSVersion' "$APP/Info.plist" | grep -qx '12.0'
xcrun vtool -show-build "$BIN" | tee /tmp/vtool.txt
grep -q 'minos 12.0' /tmp/vtool.txt
lipo -info "$BIN" | tee /tmp/lipo.txt
grep -q 'arm64' /tmp/lipo.txt
if grep -Eq 'armv7|x86_64' /tmp/lipo.txt; then
  echo "Unexpected extra architecture"
  exit 1
fi

rm -rf Payload
mkdir Payload
cp -R "$APP" Payload/
zip -qry "$ROOT/${IPA_NAME}" Payload
ls -lh "$ROOT/${IPA_NAME}"
echo "Built ${IPA_NAME} bundle ${BUNDLE_ID} MinimumOSVersion 12.0 arm64"
