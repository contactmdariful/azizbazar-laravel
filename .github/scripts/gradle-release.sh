#!/usr/bin/env bash
# Release APK for the given CPU types. Retried because plugin downloads in CI fail now and then.
set -u
for attempt in 1 2 3; do
  ./gradlew assembleRelease --no-daemon "-PreactNativeArchitectures=$1" && exit 0
  echo "::warning::Gradle failed (attempt $attempt)"; sleep 30
done
exit 1
