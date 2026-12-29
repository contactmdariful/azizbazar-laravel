#!/usr/bin/env bash
# Runs inside the CI emulator step: start the test server, install the APK, walk through the app.
set -euo pipefail
ROOT=$(pwd)
OUT="$ROOT/e2e-out"; mkdir -p "$OUT"
(cd backend && nohup php artisan serve --host=0.0.0.0 --port=8000 --no-reload >"$OUT/server.log" 2>&1 &)
(nohup php -S 0.0.0.0:8001 mobile/e2e/fake-gateway.php >"$OUT/gateway.log" 2>&1 &)
curl -fsSL "https://get.maestro.mobile.dev" | bash
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1
adb install -r mobile/android/app/build/outputs/apk/release/app-release.apk
adb logcat -c
status=0
(cd "$OUT" && maestro test --debug-output debug "$ROOT/mobile/e2e/flow.yaml") || status=$?
adb exec-out screencap -p >"$OUT/99-last-screen.png" || true
adb logcat -d >"$OUT/logcat.txt" || true
# Gather every screenshot (Maestro keeps some in hidden folders), then stop what would keep the job open.
find "$OUT" "$HOME/.maestro/tests" -name '*.png' -path '*' -exec cp -n {} "$OUT/" \; 2>/dev/null || true
pkill -f "artisan serve" || true; pkill -f "php -S" || true
killall -INT crashpad_handler 2>/dev/null || true
grep -A25 "FATAL EXCEPTION\|ReactNativeJS: .*Error" "$OUT/logcat.txt" | head -60 || true
exit $status
