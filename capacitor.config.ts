const config = {
  appId: 'com.vadevelopers.leadhunterai',
  appName: 'Lead Hunter AI',
  webDir: 'dist',
  server: {
    // When building an Android APK that uses the backend routes (/api/places, /api/ai, /api/gmail),
    // set CAPACITOR_SERVER_URL to your deployed Lead Hunter AI HTTPS URL during build.
    url: process.env.CAPACITOR_SERVER_URL || undefined,
    cleartext: false,
  },
  android: {
    backgroundColor: '#080B16',
    allowMixedContent: false,
  },
};

export default config;
