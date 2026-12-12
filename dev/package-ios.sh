#!/bin/sh
# Builds the App Store package of Cheeky Chuck and uploads it to App Store Connect.
#   sh dev/package-ios.sh <profile.mobileprovision> [upload]
# Steps CoronaBuilder 3736 leaves out or gets wrong with Xcode 27.2:
#  - it has iOS templates up to SDK 27.0 only: a copy of Solar2D in $TMP maps 27.2 to the 27.0 template (the
#    installed copy is not touched), with the download quarantine removed so its signing script may run;
#  - it copies game/Images.xcassets into the app uncompiled: actool compiles it here into Assets.car and the
#    icon entries of Info.plist (App Store Connect refuses an app without them);
#  - the app is wrapped in an .xcarchive and exported (and uploaded) by xcodebuild, which signs it with the team's
#    App Store profile.
set -eu
cd "$(dirname "$0")/.."
PROFILE=$1; UPLOAD=${2:-}
TMP=${TMPDIR:-/tmp}/cheeky-chuck-ios; rm -rf "$TMP"; mkdir -p "$TMP/out"
cp -R /Applications/Corona-3736 "$TMP/corona"; xattr -dr com.apple.quarantine "$TMP/corona" 2>/dev/null || true
R="$TMP/corona/Corona Simulator.app/Contents/Resources"
SDK=$(xcrun --sdk iphoneos --show-sdk-version)
[ -e "$R/iostemplate/iphoneos_$SDK.tar.bz" ] || ln -s iphoneos_27.0.tar.bz "$R/iostemplate/iphoneos_$SDK.tar.bz"
python3 - "$R/iOS-SDKs.json" "$SDK" <<'PY'
import json,sys;p,sdk=sys.argv[1:];j=json.load(open(p))
if not any(e['label']==sdk for e in j['ios']):
    e=dict(j['ios'][0]);e.update(label=sdk,xcodeVersion=sdk);j['ios'].insert(0,e);json.dump(j,open(p,'w'),indent=4)
PY
CC_IOS_PROFILE="$PROFILE" CC_IOS_OUT="$TMP/out" "$TMP/corona/Native/Corona/mac/bin/CoronaBuilder.app/Contents/MacOS/CoronaBuilder" build --lua dev/build-ios.lua
mkdir "$TMP/x" && (cd "$TMP/x" && unzip -q "../out/Cheeky Chuck.ipa")
APP="$TMP/x/Payload/Cheeky Chuck.app"; rm -rf "$APP/Images.xcassets"
xcrun actool game/Images.xcassets --compile "$APP" --platform iphoneos --minimum-deployment-target 15.0 --app-icon AppIcon \
  --target-device iphone --target-device ipad --output-partial-info-plist "$TMP/icons.plist" --output-format human-readable-text >/dev/null
X="$TMP/Cheeky Chuck.xcarchive"; mkdir -p "$X/Products/Applications" "$X/dSYMs"
cp -R "$APP" "$X/Products/Applications/"; cp -R "$TMP/out/Cheeky Chuck.app.dSYM" "$X/dSYMs/"
python3 - "$X" "$TMP/icons.plist" <<'PY'
import plistlib,sys,datetime;X,icons=sys.argv[1:];p=X+'/Products/Applications/Cheeky Chuck.app/Info.plist'
info=plistlib.load(open(p,'rb'));info.update(plistlib.load(open(icons,'rb')));plistlib.dump(info,open(p,'wb'),fmt=plistlib.FMT_BINARY)
plistlib.dump({'ArchiveVersion':2,'CreationDate':datetime.datetime.now(),'Name':'Cheeky Chuck','SchemeName':'Cheeky Chuck',
 'ApplicationProperties':{'ApplicationPath':'Applications/Cheeky Chuck.app','Architectures':['arm64'],'CFBundleIdentifier':info['CFBundleIdentifier'],
 'CFBundleShortVersionString':info['CFBundleShortVersionString'],'CFBundleVersion':info['CFBundleVersion'],'Team':'MHFS8A4GGU'}},open(X+'/Info.plist','wb'))
PY
DEST=export; [ "$UPLOAD" = upload ] && DEST=upload
cat > "$TMP/options.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>teamID</key><string>MHFS8A4GGU</string>
<key>signingStyle</key><string>automatic</string><key>destination</key><string>$DEST</string></dict></plist>
PL
xcodebuild -exportArchive -archivePath "$X" -exportOptionsPlist "$TMP/options.plist" -exportPath build/ios -allowProvisioningUpdates
[ "$DEST" = upload ] || node scripts/check-no-ai-mentions.mjs "build/ios/Cheeky Chuck.ipa"
