import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Soirely Guest',
  slug: 'soirely-guest',
  version: '0.0.0',
  scheme: 'soirely-guest',
  orientation: 'default',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  backgroundColor: '#F4F4F7',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.soirely.guest',
  },
  android: {
    package: 'com.soirely.guest',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      monochromeImage: './assets/adaptive-icon-mono.png',
      backgroundColor: '#FFFFFF',
    },
  },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-system-ui',
    [
      'expo-splash-screen',
      { backgroundColor: '#F4F4F7', image: './assets/splash-icon.png', imageWidth: 140 },
    ],
  ],
  experiments: { typedRoutes: true },
};

export default config;
