# Publishing the Aziz Bazar customer app

1. Raise `version` and `android.versionCode` in `app.json` (and `version` in `package.json`), push to `main`.
2. The workflow "Aziz Bazar customer app (Android)" builds it and runs it in an emulator. The test APK and the
   screenshots are on the `customer-ci-output` branch.
3. Sign the APK with the owner's Android key (never commit the key or its password):
   `zipalign -p 4 in.apk aligned.apk && apksigner sign --ks <key.jks> --ks-key-alias <alias> --out aziz-bazar.apk aligned.apk`
4. Put it at `frontend/public/downloads/aziz-bazar.apk` and write `aziz-bazar.json`
   (`{"version":"x.y.z","apk":"/downloads/aziz-bazar.apk","size":bytes}`). Installed apps then offer the update.

Every update must be signed with the same key, or phones refuse to install it.
