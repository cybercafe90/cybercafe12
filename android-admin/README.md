# BABA'S CYBER CAFE Admin for Android

Standalone native Android owner companion. It does not alter the website, production database, Cloudflare deployment, payment configuration, or Supabase functions.

## Security
- Supabase Auth password sign-in over HTTPS.
- Checks public.user_roles for role = owner before granting the app dashboard.
- Rotating refresh token stored using AndroidX EncryptedSharedPreferences.
- Biometric or device-credential confirmation is required to unlock a saved session.
- Use only the Supabase publishable/anon key. Never enter a service-role key.
- Website modules open in the system browser and continue to enforce their own authorization; this app does not bypass website login.

## Build
Open this directory in Android Studio (JDK 17, Android SDK 35), or run gradle :app:assembleDebug.
APK output: app/build/outputs/apk/debug/app-debug.apk.
The GitHub Actions build pins Gradle 8.9 for Android Gradle Plugin compatibility.

On first launch, enter the Supabase project URL and public anon/publishable key from the website's local environment configuration.

## Current scope
This first native shell includes owner authentication, biometric unlock and shortcuts to existing owner portals. It does not yet show live dashboard metrics or native CRUD/payment controls: those require verified production table/function contracts and dedicated owner-only API endpoints. No payment, refund, provider, or service-setting action is exposed natively.
