#!/usr/bin/env bash
# Builds the downloadable WordPress plugin zip served at /downloads/azizbazar-reseller-sync.zip
# (reseller panel → API & integrations) and the update manifest /downloads/azizbazar-reseller-sync.json that
# installed copies check ("Update available" in WordPress) and the reseller panel shows (version + changelog).
# Run after changing integrations/wordpress/azizbazar-reseller-sync.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/integrations/wordpress"
out="$root/frontend/public/downloads/azizbazar-reseller-sync.zip"
mkdir -p "$(dirname "$out")"
rm -f "$out"
zip -qr -X "$out" azizbazar-reseller-sync -x '*.DS_Store' '*/.git*'
python3 "$root/tools/wp-plugin-manifest.py" azizbazar-reseller-sync "$root/frontend/public/downloads/azizbazar-reseller-sync.json"
echo "built $out ($(du -h "$out" | cut -f1)) and manifest"

# API client libraries (the PHP file is zipped so the web server never runs it)
lib="$root/integrations/libraries"
rm -f "$root/frontend/public/downloads/azizbazar-api-php.zip"
(cd "$lib" && zip -qX "$root/frontend/public/downloads/azizbazar-api-php.zip" azizbazar-api.php)
cp "$lib/azizbazar-api.mjs" "$root/frontend/public/downloads/azizbazar-api.mjs"
echo "built API libraries"
