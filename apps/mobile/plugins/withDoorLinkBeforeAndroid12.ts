import configPlugins, { type ConfigPlugin } from 'expo/config-plugins';

const { AndroidConfig, withAndroidManifest } = configPlugins;

const ACTIVITY = 'expo.modules.doorlink.DoorLinkActivity';

// Before Android 12 a pattern cannot leave out a slash, so DoorLinkActivity sorts the links there (sc-224301).
export const withDoorLinkBeforeAndroid12: ConfigPlugin<string | undefined> = (config, host) =>
  withAndroidManifest(config, (manifest) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest.modResults);
    const others = (application.activity ?? []).filter(
      (activity) => activity.$['android:name'] !== ACTIVITY,
    );
    application.activity = host == null ? others : [...others, doorLinkActivity(host)];

    return manifest;
  });

function doorLinkActivity(host: string) {
  return {
    $: {
      'android:name': ACTIVITY,
      'android:enabled': '@bool/soirely_door_link_before_android_12' as const,
      'android:exported': 'true' as const,
      'android:excludeFromRecents': 'true' as const,
      'android:noHistory': 'true' as const,
      // Its own task, or opening it would bring Planner forward on the way to the browser.
      'android:taskAffinity': '',
      'android:theme': '@android:style/Theme.NoDisplay',
    },
    'intent-filter': [
      {
        $: { 'android:autoVerify': 'true' as const },
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
        ],
        data: [
          {
            $: {
              'android:scheme': 'https',
              'android:host': host,
              'android:pathPattern': '/d/........',
            },
          },
        ],
      },
    ],
  };
}
