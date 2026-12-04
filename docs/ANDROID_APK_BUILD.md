# Building a Real Android APK for Lead Hunter AI

Lead Hunter AI uses a server backend (`server.ts`) for Google Gemini, Google Places, website verification, and Gmail sending, so the APK connects to your deployed HTTPS URL.

## Option 1: Build APK via GitHub Actions (No Local Android Studio Needed)

1. Deploy/Share Lead Hunter AI in AI Studio so your HTTPS URL is live.
2. Push this project folder to a GitHub repository.
3. Open **Actions -> Build Android APK -> Run workflow**, paste your deployed HTTPS URL, and download the generated `lead-hunter-ai-apk` artifact containing `lead-hunter-ai.apk`.
4. (Optional) Place `lead-hunter-ai.apk` inside `public/lead-hunter-ai.apk` to enable the in-app **Download APK** button in **Settings**.

## Option 2: Build APK Locally with Android Studio / Capacitor

```bash
npm install
npm run build
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
export CAPACITOR_SERVER_URL="https://YOUR-DEPLOYED-APP-URL"
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```

Your installable APK will be generated at:
`android/app/build/outputs/apk/debug/app-debug.apk`

## Option 3: Trusted Web Activity (TWA) APK via Bubblewrap

```bash
npx @bubblewrap/cli init --manifest https://YOUR-DEPLOYED-APP-URL/manifest.webmanifest
npx @bubblewrap/cli build
```
