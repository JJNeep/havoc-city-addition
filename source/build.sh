#!/bin/bash
# Builds the game from source/game/ into source/out/:
#   havoc-city.html  the page as published on claude.ai (no debug hooks)
#   dbg.html         the same plus window.__havoc debug hooks, used by the tests
# Both end with the built-in mods from source/mods/ (out/mods.js).
# With TEST_DIR=<folder> it also writes <folder>/index.html, the debug build without the mods as a full page for the
# test scripts, and <folder>/mods.html, the same with the mods.
set -e
cd "$(dirname "$0")"
FILES="00-head.html 10-core.js 12-look.js 13-sounds.js 20-cars.js 30-world.js 31-mapkit.js 35d-perth-data.js 35o-perth-osm-data.js 35o-perthosm.js 35b-osmbldg.js 35t-towers.js 35u-terms.js 35h-hills.js 35m-mapv2.js 35n-names.js 35-perth.js 35l-perthlegacy.js 36-nyc.js 37-base.js 37t-testzone.js 35g-perthgen.js 40-vehicles.js 50-peds.js
  55-hero.js 55s-splat.js 57-weapons.js 57i-inv.js 57j-loot.js 58-shops.js 59-boom.js 59a-gunship.js 60-game.js 61-destruct.js 61b-rubble.js 61v-voxels.js 61t-breakables.js 61p-indoor.js 62-air.js 62b-airport.js 63-bigmap.js 63s-spawn.js 63g-god.js 64-net.js 65-peer.js
  66-stores.js 66f-food.js 66b-beach.js 67-dealer.js 68-extras.js 68c-construct.js 68m-military.js 68s-school.js 69-gfx.js 69w-weather.js 70-missions.js 70j-jobs.js 70k-placejobs.js 70q-quests.js"
mkdir -p out
b() { (cd game && cat $FILES $1 99-boot.js) > "$2" && printf '\n})();\n</script>\n' >> "$2"; }
b "" out/havoc-city.html
b 98-debug.js out/dbg.html
sed -n '/<script>/,/<\/script>/p' out/havoc-city.html | sed '1d;$d' > out/check.js && node --check out/check.js && echo SYNTAX_OK
# The built-in mods (source/mods/, by JJNeep) as a second script: the mod list, each mod wrapped as a function the
# mod API runs when the mod is switched on, then the API itself, which starts the mods the player has on.
{ printf '// Built-in mods: Havoc Replay, Havoc GPS, Havoc Pad and the Havoc Mod API, by JJNeep (github.com/JJNeep/havoc-mods).\n'
  cat mods/catalog.js
  for m in havoc-replay havoc-gps havoc-pad; do printf "window.__HAVOC_MODS_BUILTIN.code['%s'] = function () {\n" $m; cat mods/$m.js; printf '\n};\n'; done
  cat mods/api.js; printf "\nwindow.HavocMods.boot('builtin');\n"; } > out/mods.js
node --check out/mods.js && ! grep -qi '</script' out/mods.js && echo MODS_OK
cp out/dbg.html out/dbg-nomods.html
for f in out/havoc-city.html out/dbg.html; do { printf '<script>\n'; cat out/mods.js; printf '</script>\n'; } >> $f; done
echo "debug refs in release: $(grep -cP '__havoc\b' out/havoc-city.html || true)"
if [ -n "$TEST_DIR" ]; then
  mkdir -p "$TEST_DIR"
  # index.html: the debug build without the mods (what the test scripts open); mods.html: with them
  pg() { printf '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}[hidden]{display:none!important}</style></head><body>'; cat "$1"; printf '</body></html>'; }
  pg out/dbg-nomods.html > "$TEST_DIR/index.html"
  pg out/dbg.html > "$TEST_DIR/mods.html"
  cp out/dbg.html "$TEST_DIR/dbg.html"
fi
