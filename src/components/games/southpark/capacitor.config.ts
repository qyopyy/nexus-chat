import type { CapacitorConfig } from '@capacitor/cli';

// The iOS and Android apps are shells around the live site. A Vercel deploy
// updates the game on the next launch. A new IPA is only needed for native
// changes (permissions, bundle id, icon).
const url = process.env.SOUTHPARK_URL || 'https://nexusproject.cc/southpark/';

const config: CapacitorConfig = {
  appId: 'hu.qyopy.southpark',
  appName: 'Fractured Stick',
  webDir: 'dist',
  appendUserAgent: 'FracturedStick',
  server: {
    url,
    cleartext: false,
    allowNavigation: [
      'nexusproject.cc',
      '*.nexusproject.cc',
      '*.vercel.app',
      '*.supabase.co'
    ]
  },
  android: {
    allowMixedContent: false
  },
  ios: {
    contentInset: 'automatic'
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#0b1220'
    }
  }
};

export default config;
