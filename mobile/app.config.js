/* global __dirname */
// Expo app configuration for the Trikon ERP mobile app.
//
// API / web URLs can be overridden at build time with environment variables:
//   EXPO_PUBLIC_API_URL  (default https://api.erp.mwm247.com/api)
//   EXPO_PUBLIC_WEB_URL  (default https://erp.mwm247.com)
//   APP_VARIANT=development  -> allows plain-http (cleartext) traffic for local dev servers.
const fs = require('fs');
const path = require('path');

const IS_DEV = process.env.APP_VARIANT === 'development';
// Android push (FCM) needs google-services.json from Firebase. Put it in mobile/
// (or point GOOGLE_SERVICES_JSON at it, e.g. an EAS file secret).
const GOOGLE_SERVICES = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://api.erp.mwm247.com/api';
const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL || 'https://erp.mwm247.com';

module.exports = {
  expo: {
    name: IS_DEV ? 'Trikon ERP (Dev)' : 'Trikon ERP',
    slug: 'trikon-erp',
    scheme: 'trikonerp',
    version: '1.0.8',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },
    ios: {
      bundleIdentifier: IS_DEV ? 'com.trikon.erp.dev' : 'com.trikon.erp',
      buildNumber: '3',
      supportsTablet: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        // Only the dev variant may talk to plain-http servers on the local network.
        ...(IS_DEV ? { NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoads: true } } : {}),
      },
    },
    android: {
      package: IS_DEV ? 'com.trikon.erp.dev' : 'com.trikon.erp',
      versionCode: 8,
      ...(GOOGLE_SERVICES ? { googleServicesFile: GOOGLE_SERVICES } : {}),
      adaptiveIcon: {
        backgroundColor: '#FFFFFF',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      // Attachments are picked through the system document picker, which needs no
      // storage permission. CAMERA is for "Take photo" (profile photo / task photos).
      // Block permissions we never use.
      // POST_NOTIFICATIONS / VIBRATE: admin approval alerts (expo-notifications).
      permissions: ['android.permission.INTERNET', 'android.permission.CAMERA', 'android.permission.POST_NOTIFICATIONS', 'android.permission.VIBRATE'],
      blockedPermissions: [
        'android.permission.RECORD_AUDIO',
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
      ],
    },
    web: { favicon: './assets/favicon.png' },
    plugins: [
      'expo-secure-store',
      [
        'expo-notifications',
        {
          icon: './assets/android-icon-monochrome.png',
          color: '#0f3d33',
          defaultChannel: 'approvals',
        },
      ],
      'expo-sharing',
      '@react-native-community/datetimepicker',
      [
        'expo-image-picker',
        {
          photosPermission: 'Trikon ERP uses your photos to set your profile picture and attach pictures to tasks.',
          cameraPermission: 'Trikon ERP uses the camera to take your profile picture and photos for tasks.',
          microphonePermission: false,
        },
      ],
      [
        'expo-build-properties',
        {
          android: { usesCleartextTraffic: IS_DEV },
        },
      ],
      // Trust system CAs + bundled SSL.com TLS RSA Root CA 2022 (older Android lacks it).
      ['./plugins/withNetworkSecurityConfig', { allowCleartext: IS_DEV }],
    ],
    extra: {
      apiUrl: API_URL,
      webUrl: WEB_URL,
      appVariant: IS_DEV ? 'development' : 'production',
      eas: {
        projectId: '41b61dd2-886c-4ed0-82c6-4acedd531a56',
      },
    },
  },
};