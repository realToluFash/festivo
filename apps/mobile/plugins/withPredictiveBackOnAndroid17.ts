import configPlugins, { type ConfigPlugin } from 'expo/config-plugins';

const { AndroidConfig, withAndroidManifest } = configPlugins;

export const withPredictiveBackOnAndroid17: ConfigPlugin = (config) =>
  withAndroidManifest(config, (manifest) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest.modResults);
    // API 36 keeps the key dispatch verified in sc-199003 (#200750).
    Object.assign(application.$, {
      'android:enableOnBackInvokedCallback': '@bool/soirely_predictive_back',
    });
    return manifest;
  });
