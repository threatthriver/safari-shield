#!/bin/zsh
# Builds build/SafariShield.app (local, ad-hoc signed) with the Safari extension and content blocker inside.
set -e
cd "$(dirname "$0")"
python3 Shield/generate.py
APP=build/SafariShield.app
EXT=$APP/Contents/PlugIns/Extension.appex
BLK=$APP/Contents/PlugIns/Blocker.appex
rm -rf build
mkdir -p $APP/Contents/MacOS $APP/Contents/Resources $EXT/Contents/MacOS $EXT/Contents/Resources $BLK/Contents/MacOS $BLK/Contents/Resources
swiftc App/main.swift -o $APP/Contents/MacOS/SafariShield -module-name SafariShield
swiftc Handler/SafariWebExtensionHandler.swift -o $EXT/Contents/MacOS/Extension \
  -module-name Extension -application-extension -parse-as-library \
  -Xlinker -e -Xlinker _NSExtensionMain -framework SafariServices
swiftc Blocker/ContentBlockerRequestHandler.swift -o $BLK/Contents/MacOS/Blocker \
  -module-name Blocker -application-extension -parse-as-library \
  -Xlinker -e -Xlinker _NSExtensionMain
cp App/Info.plist $APP/Contents/Info.plist
cp Icon/AppIcon.icns $APP/Contents/Resources/
for s in 48 96 128 256 512; do cp Icon/icon-$s.png Extension/Resources/; done
cp Handler/Info.plist $EXT/Contents/Info.plist
cp -R Extension/Resources/. $EXT/Contents/Resources/
cp Blocker/Info.plist $BLK/Contents/Info.plist
cp Blocker/blockerList.json $BLK/Contents/Resources/
codesign --force --sign - --entitlements App.entitlements $EXT
codesign --force --sign - --entitlements App.entitlements $BLK
codesign --force --sign - --entitlements App.entitlements $APP
echo "Built $APP"
