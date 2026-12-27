#!/usr/bin/env bash
# Builds the downloadable WordPress plugin zip served at /downloads/azizbazar-reseller-sync.zip
# (reseller panel → API & integrations). Run after changing integrations/wordpress/azizbazar-reseller-sync.
set -euo pipefail
cd "$(dirname "$0")/../integrations/wordpress"
out=../../frontend/public/downloads/azizbazar-reseller-sync.zip
mkdir -p "$(dirname "$out")"
rm -f "$out"
zip -qr -X "$out" azizbazar-reseller-sync -x '*.DS_Store' '*/.git*'
echo "built $out ($(du -h "$out" | cut -f1))"
