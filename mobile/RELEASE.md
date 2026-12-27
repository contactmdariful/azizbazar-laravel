# AB Reseller — রিলিজ করার নিয়ম

`mobile/` ফোল্ডারে কিছু পুশ হলে GitHub Actions ("AB Reseller app") APK বানায় ও ইমুলেটরে চালিয়ে দেখে।

## টেস্ট APK
ওই রানের **Artifacts → ab-reseller-test-apk**। এটা শুধু নিজেদের পরীক্ষার জন্য (আসল azizbazar.com-এর সাথেই কাজ করে, তাই অর্ডার দিলে আসল অর্ডার হবে)।

## রিসেলারদের জন্য রিলিজ — একবারই করতে হবে
অ্যাপ সাইন করার একটা নিজস্ব key লাগবে। **এই ফাইল আর পাসওয়ার্ড হারালে পরে আর অ্যাপ আপডেট দেওয়া যাবে না**, তাই নিরাপদে রাখুন। কাউকে পাঠাবেন না, রিপোজিটরিতে রাখবেন না।

1. Java থাকা কম্পিউটারে:
   `keytool -genkeypair -v -keystore ab-reseller.jks -alias abreseller -keyalg RSA -keysize 2048 -validity 10000`
2. Base64 করুন — Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("ab-reseller.jks")) | Set-Clipboard`; Mac: `base64 -i ab-reseller.jks | pbcopy`; Linux: `base64 -w0 ab-reseller.jks`
3. GitHub → রিপোজিটরি → Settings → Secrets and variables → Actions → New repository secret:
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (abreseller), `ANDROID_KEY_PASSWORD`
4. Actions → "AB Reseller app (Android)" → **Run workflow**।

তখন সাইন করা APK রিলিজ হয়ে নিজে থেকেই `azizbazar.com/downloads/ab-reseller.apk`-এ চলে যায়, আর রিসেলার ড্যাশবোর্ডে ডাউনলোড পপআপ দেখায়।
আগে টেস্ট APK ইনস্টল করা থাকলে সেটা আনইনস্টল করে নিতে হবে (সাইন আলাদা)।

## পরের ভার্সন
`app.json`-এ `version` (যেমন 1.0.1) আর `android.versionCode` (+1) বাড়িয়ে পুশ করলেই হবে। পুরোনো অ্যাপ নিজে থেকেই আপডেটের কথা জানাবে।
