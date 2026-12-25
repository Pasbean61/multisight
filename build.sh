#!/bin/bash
# Builds "MultiSight.app" (Apple silicon + Intel) from the sources in this folder.
# Usage: ./build.sh [destination folder]   (default: dist/, e.g. ./build.sh ~/Applications)
set -euo pipefail
cd "$(dirname "$0")"
DEST="${1:-dist}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
# put the app together and sign it in a scratch folder, then install it: Finder adds its own
# attributes to an app on the Desktop, and signing refuses a bundle that carries them
APP="$TMP/MultiSight.app"

# icon: icon-1024.png is the master (the artwork on a transparent 1024 px canvas)
if [ ! -f AppIcon.icns ] || [ icon-1024.png -nt AppIcon.icns ]; then
  SET="$TMP/AppIcon.iconset"; mkdir -p "$SET"
  for s in 16 32 128 256 512; do
    sips -z "$s" "$s" icon-1024.png --out "$SET/icon_${s}x${s}.png" >/dev/null
    sips -z "$((s * 2))" "$((s * 2))" icon-1024.png --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$SET" -o AppIcon.icns
fi

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web" "$APP/Contents/Resources/skills"
swiftc -O -swift-version 5 -target arm64-apple-macos14.0 main.swift -o "$TMP/arm64" 2>"$TMP/arm.log" || { cat "$TMP/arm.log"; exit 1; }
if swiftc -O -swift-version 5 -target x86_64-apple-macos14.0 main.swift -o "$TMP/x86_64" 2>"$TMP/x86.log"; then
  lipo -create "$TMP/arm64" "$TMP/x86_64" -output "$APP/Contents/MacOS/MultiSight"
else
  echo "note: Intel build failed, shipping Apple silicon only"; cp "$TMP/arm64" "$APP/Contents/MacOS/MultiSight"
fi
cp web/index.html web/app.js "$APP/Contents/Resources/web/"
# every folder in skills/ is one person; sources.md is for readers, not for the app
cp -R skills/* "$APP/Contents/Resources/skills/"
find "$APP/Contents/Resources/skills" -name sources.md -delete
cp AppIcon.icns "$APP/Contents/Resources/"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>MultiSight</string>
  <key>CFBundleDisplayName</key><string>MultiSight</string>
  <key>CFBundleIdentifier</key><string>local.multisight.chat</string>
  <key>CFBundleExecutable</key><string>MultiSight</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleURLTypes</key>
  <array><dict>
    <key>CFBundleURLName</key><string>local.multisight.chat</string>
    <key>CFBundleURLSchemes</key><array><string>multisight</string></array>
  </dict></array>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>AI 依据公开资料模拟人物视角，并非本人言论。</string>
</dict>
</plist>
PLIST
xattr -cr "$APP"
codesign --force --sign - "$APP"
mkdir -p "$DEST"
rm -rf "$DEST/MultiSight.app"
ditto "$APP" "$DEST/MultiSight.app"
touch "$DEST/MultiSight.app"
echo "built: $DEST/MultiSight.app ($(lipo -archs "$DEST/MultiSight.app/Contents/MacOS/MultiSight"))"
