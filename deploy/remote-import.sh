#!/usr/bin/env bash
# Runs on the server. Input: ~/azizbazar-data/{db,files}. Full refresh of data + files; never prints data.
set -uo pipefail
PHP=/opt/cpanel/ea-php83/root/usr/bin/php
APP=~/azizbazar-app/app
SH=~/azizbazar-app/shared
D=~/azizbazar-data
if [ -f "$SH/CUTOVER_DONE" ] && [ "${FORCE:-}" != "yes" ]; then echo "ABORT: cut-over already done; refusing to overwrite live data"; exit 5; fi
cd "$APP" || exit 2
echo "== files"
for b in $(ls "$D/files" 2>/dev/null); do
  case "$b" in reseller-avatars|return-inspections) dest="$SH/storage/app/private/$b";; *) dest="$SH/storage/app/public/$b";; esac
  mkdir -p "$dest"; cp -a "$D/files/$b/." "$dest/"
  echo "bucket $b: $(find "$dest" -type f | wc -l) files, $(du -sh "$dest" | cut -f1)"
done
echo "== database"
"$PHP" artisan data:import "$D/db" 2>&1 | sed -E 's/\x1b\[[0-9;]*m//g'
rc=${PIPESTATUS[0]}
"$PHP" artisan cache:clear >/dev/null 2>&1 || true
cp "$D/db/_files.json" /tmp/_files.json 2>/dev/null && "$PHP" -r '$j=json_decode(file_get_contents("/tmp/_files.json"),true); echo "files source=".json_encode($j["objects"])." failed=".json_encode($j["failed"])."\n"; foreach(($j["failed_names"]??[]) as $n) echo "  missing: $n\n";'
rm -rf "$D" /tmp/_files.json
echo "IMPORT_EXIT=$rc"
