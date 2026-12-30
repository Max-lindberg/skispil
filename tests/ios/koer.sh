#!/bin/zsh
# Den byggede fil i den rigtige Safari på en iPhone i simulatoren, med to fingre på glasset. Flere fejl kan kun ses her og ikke i Chrome med telefonmål.
# tests/ios/koer.sh <mappe til billeder> [Safari|Hjemmeskaerm|FraIkonet] [sekunder fra start til kastet]
#   Safari = i browseren. Hjemmeskaerm = læg spillet på hjemmeskærmen, og åbn det derfra. FraIkonet = det ligger der allerede
#   Kastet skal komme ca. 0,3 s før kanten: 2.5 ved Big Air i parken, 4.3 ved Large på den gamle bane
# RUM=navn foran: Safari er med i et prøverum, hvor en anden browser også kan være (se tests/andre.mjs). Uden er den alene
# Kræver Xcode med en iOS-simulator og xcodegen (brew install xcodegen). Byg først: npm run build
HER="${0:A:h}"; UD="${${1:-$TMPDIR/ski/ios-billeder}:A}"; HVAD="${2:-Safari}"; KAST="${3:-2.5}"; T="${TMPDIR:-/tmp}/ski/ios"; URL=http://127.0.0.1:3480/
mkdir -p "$T" "$UD"
rsync -a --delete --exclude bygget --exclude '*.xcodeproj' "$HER/" "$T/"
cd "$T"
DEV=$(xcrun simctl list devices available | grep -m1 'Crab iPhone' | grep -oE '[0-9A-F-]{36}')
[[ -n $DEV ]] || DEV=$(xcrun simctl create 'Crab iPhone 17' 'iPhone 17') || exit 1
node server.mjs 3480 "$HER/../../dist" maal.js > "$UD/log.txt" 2>&1 &
SRV=$!
trap 'kill $SRV; xcrun simctl shutdown $DEV' EXIT
xcrun simctl boot $DEV 2>/dev/null; xcrun simctl bootstatus $DEV > /dev/null
xcodegen generate -q && xcodebuild build-for-testing -project CrabProeve.xcodeproj -scheme Proeve -destination "id=$DEV" -derivedDataPath bygget -quiet 2>&1 | grep -E 'error|FAILED'
if [[ $HVAD != FraIkonet ]]; then
  xcrun simctl terminate $DEV com.apple.mobilesafari 2>/dev/null; sleep 2
  for i in 1 2 3 4 5; do xcrun simctl openurl $DEV $URL 2>/dev/null && break; sleep 4; done # siger nej lige efter, at Safari er lukket
fi
TEST_RUNNER_UD="$UD" TEST_RUNNER_KAST="$KAST" xcodebuild test-without-building -project CrabProeve.xcodeproj -scheme Proeve -destination "id=$DEV" -derivedDataPath bygget -only-testing:Proeve/Proeve/test$HVAD > "$UD/xcode.txt" 2>&1
KODE=$?
grep -E 'error:|passed \(|failed \(' "$UD/xcode.txt" | cut -c1-200
grep -vE '^[0-9.]+ FART' "$UD/log.txt"; grep -E '^[0-9.]+ FART.*play' "$UD/log.txt" | tail -2
exit $KODE
