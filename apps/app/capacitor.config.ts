import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.recallstack.app',
  appName: 'RecallStack',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
    },
    PrivacyScreen: {
      enabled: true,
      android: {
        dimBackground: true,
      },
    },
  },
};

export default config;
