#!/bin/sh
# Makes a signed App Store package. It does not upload anything.
#   VERGE_TEAM_ID=ABCDE12345 ios/archive.sh ~/verge-release
# A distribution certificate for the team must be in the keychain, or Xcode must
# be signed in to an account that can create one (-allowProvisioningUpdates).
set -eu
: "${VERGE_TEAM_ID:?Set VERGE_TEAM_ID to the Apple team that will sell the app}"
out=${1:?Name an output folder}
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
xcodebuild -quiet -project "$here/VergeCommon.xcodeproj" -scheme VergeCommon -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$out/VergeCommon.xcarchive" -derivedDataPath "$out/derived" \
  DEVELOPMENT_TEAM="$VERGE_TEAM_ID" ${VERGE_PROVISIONING:-} archive
cat > "$out/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>export</string>
  <key>teamID</key><string>$VERGE_TEAM_ID</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$out/VergeCommon.xcarchive" -exportPath "$out/export" \
  -exportOptionsPlist "$out/ExportOptions.plist" ${VERGE_PROVISIONING:-}
# A library the app cannot find at launch closes it on every real phone, while the simulator and Xcode
# still run it. So the package is refused unless each one it asks for is inside and on its search path.
check=$(mktemp -d); trap 'rm -rf "$check"' EXIT
unzip -q "$out"/export/*.ipa -d "$check"; app=$check/Payload/VergeCommon.app
otool -l "$app/VergeCommon" | grep -A2 LC_RPATH | grep -q 'path @executable_path/Frameworks ' || { echo "REFUSED: the app does not look for libraries in its own Frameworks folder" >&2; exit 1; }
otool -L "$app/VergeCommon" | sed -n 's|^[[:space:]]*@rpath/\(.*\) (compat.*|\1|p' | while read -r library; do
  [ -e "$app/Frameworks/$library" ] || { echo "REFUSED: $library is not in the package" >&2; exit 1; }
done
shasum -a 256 "$out"/export/*.ipa
