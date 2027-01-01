import type { ExpoConfig } from 'expo/config';

import { withAuthenticatorQueried } from './plugins/withAuthenticatorQueried.ts';
import { withDoorLinkBeforeAndroid12 } from './plugins/withDoorLinkBeforeAndroid12.ts';
import { withFontScaleKept } from './plugins/withFontScaleKept.ts';
import { withPredictiveBackOnAndroid17 } from './plugins/withPredictiveBackOnAndroid17.ts';
import { withScheme } from './src/theme/tokens.ts';

// icon.png and splash-icon.png are drawn on the base, so the native shell keeps it under every scheme.
const tokens = withScheme(undefined);

/**
 * Expo configuration, as code so it can read the environment.
 *
 * The API URL is bundled here rather than fetched at boot, which is the
 * OPPOSITE of apps/web — and deliberately so. A web deployment serves one built
 * image to every environment, so baking its URL in is the bug that cost an
 * afternoon. A mobile bundle is the artefact: it is built per environment and
 * shipped through a store or an update channel, so there is no later moment at
 * which a file beside it could be rewritten.
 *
 * What is NOT acceptable in either is a literal in a source file. See the
 * README for pointing a device on the same network at a development machine.
 */
// Apple's answer on Android comes back by this https link, which Android opens in the app only once
// assetlinks.json on the same host has verified it (autoVerify). Absent in development.
const appleAppLink = process.env.EXPO_PUBLIC_APPLE_APP_LINK?.startsWith('https://')
  ? new URL(process.env.EXPO_PUBLIC_APPLE_APP_LINK)
  : null;
// Google's Confirm it's you comes back the same way (sc-135116); a test build without it comes back on the scheme.
const googleAppLink = process.env.EXPO_PUBLIC_GOOGLE_APP_LINK?.startsWith('https://')
  ? new URL(process.env.EXPO_PUBLIC_GOOGLE_APP_LINK)
  : null;

// A door code's QR carries https://<web>/d/<code> (DoorCodeLink), which opens here where the app is
// installed: iOS by applinks in the web's apple-app-site-association, Android once assetlinks.json verifies it.
const webLink = process.env.EXPO_PUBLIC_WEB_URL?.startsWith('https://')
  ? new URL(process.env.EXPO_PUBLIC_WEB_URL)
  : null;

// The passkeys' relying party (sc-86888): the app uses its passkeys only once its apple-app-site-association names the app.
// Absent on a local stack, whose relying party localhost no associated domain can name, so that build offers no passkey.
const relyingParty = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(process.env.EXPO_PUBLIC_RELYING_PARTY ?? '')
  ? process.env.EXPO_PUBLIC_RELYING_PARTY
  : undefined;

const associatedDomains = [
  ...(webLink == null ? [] : [`applinks:${webLink.host}`]),
  ...(relyingParty == null ? [] : [`webcredentials:${relyingParty}`]),
];

const doorLinks =
  webLink == null
    ? []
    : [
        // Android 11 and earlier skip pathAdvancedPattern, and a filter left with no path claims the whole host.
        // This one keeps a path there; no code has a U. withDoorLinkBeforeAndroid12 opens their links.
        { scheme: 'https', host: webLink.host, path: '/d/UUUUUUUU' },
        { scheme: 'https', host: webLink.host, pathAdvancedPattern: '/d/[^/]{8}' },
      ];

const verifiedLinks = [
  ...(appleAppLink == null
    ? []
    : [[{ scheme: 'https', host: appleAppLink.host, pathPrefix: appleAppLink.pathname }]]),
  ...(googleAppLink == null
    ? []
    : [[{ scheme: 'https', host: googleAppLink.host, pathPrefix: googleAppLink.pathname }]]),
  ...(doorLinks.length === 0 ? [] : [doorLinks]),
];

const cameraPermission = 'Soirely uses the camera to scan the codes guests show at the door.';

const config: ExpoConfig = {
  name: 'Soirely',
  slug: 'soirely',
  version: '0.0.0',
  scheme: 'soirely',
  orientation: 'default',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  backgroundColor: tokens.colorPage,
  // No newArchEnabled either, and for the same reason as the edge-to-edge flag
  // below: the New Architecture is the only architecture in this SDK, so the
  // toggle no longer exists. Both keys typecheck as errors rather than being
  // ignored, which is the good outcome — a silently-accepted dead flag reads
  // as a decision somebody made.
  locales: {
    en: './locales/en.json',
    es: './locales/es.json',
    fr: './locales/fr.json',
    pt: './locales/pt.json',
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.soirely.app',
    // The native Sign in with Apple sheet, which App Store review asks for beside Google.
    usesAppleSignIn: true,
    // Event day pushes are time-sensitive, so they break through Focus (sc-13214).
    entitlements: { 'com.apple.developer.usernotifications.time-sensitive': true },
    // Asked before Open Mail (sc-29071) and Add to my authenticator app (sc-40025) are shown, which iOS answers only for a scheme listed here.
    // Print new trays asks the printer itself over IPP, which local network privacy governs (sc-4018).
    infoPlist: {
      LSApplicationQueriesSchemes: ['message', 'otpauth', 'whatsapp', 'mailto'],
      NSBonjourServices: ['_ipp._tcp', '_ipps._tcp'],
      NSLocalNetworkUsageDescription:
        'Soirely checks your ticket printer over your local network, so a ticket that does not print shows as Print failed.',
    },
    ...(associatedDomains.length === 0 ? {} : { associatedDomains }),
  },
  android: {
    package: 'com.soirely.app',
    // EAS sets GOOGLE_SERVICES_JSON to the path of its secret file variable; the file is in no commit (sc-106955).
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      monochromeImage: './assets/adaptive-icon-mono.png',
      backgroundColor: tokens.colorAccent,
    },
    ...(verifiedLinks.length === 0
      ? {}
      : {
          // One filter each: Android crosses every host in a filter with every path in it.
          intentFilters: verifiedLinks.map((data) => ({
            action: 'VIEW',
            autoVerify: true,
            data,
            category: ['BROWSABLE', 'DEFAULT'],
          })),
        }),
    // There is deliberately NO edge-to-edge flag here. This SDK has none — the
    // toggle was removed because Android now enforces edge to edge, so the
    // layout always owns the area behind the system bars.
    //
    // Which makes the safe-area wrapper load-bearing rather than polite:
    // src/components/Screen.tsx is the only thing keeping content out of the
    // status bar and off the home indicator, and a screen built on a bare View
    // will look correct on the simulator it was written on and put a button
    // under the gesture bar on the next device.
  },
  web: {
    bundler: 'metro',
    output: 'single',
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-localization',
    'expo-web-browser',
    'expo-apple-authentication',
    'expo-system-ui',
    'expo-notifications',
    'expo-sharing',
    [
      'expo-camera',
      {
        cameraPermission,
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    // The system's photo picker needs no library access, so nothing asks for it.
    // A false cameraPermission here strips the camera from the whole Android app, the door scanner included (sc-223730).
    [
      'expo-image-picker',
      { photosPermission: false, cameraPermission, microphonePermission: false },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: tokens.colorPage,
        // The owner put the symbol on iOS's launch screen too, departing from the HIG on purpose (sc-23302).
        // expo-splash-screen centres the image on a 288 dp canvas, which Android masks to a 192 dp circle.
        android: { image: './assets/splash-icon.png', imageWidth: 288 },
        ios: { image: './assets/launch-tile.png', imageWidth: 120 },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    // Read at build time from the environment, never written as a literal.
    // Absent is a legitimate state in development — src/config.ts explains
    // what it falls back to and why that is safe only on a simulator.
    apiUrl: process.env.EXPO_PUBLIC_API_URL,
    webUrl: process.env.EXPO_PUBLIC_WEB_URL,
    environment: process.env.EXPO_PUBLIC_ENVIRONMENT ?? 'development',
    privacyEmail: process.env.EXPO_PUBLIC_PRIVACY_EMAIL,
    mercureUrl: process.env.EXPO_PUBLIC_MERCURE_URL,
    // Google's endpoints and the iOS client's id; absent, src/config.ts uses the local sandbox.
    googleAuthorizeUrl: process.env.EXPO_PUBLIC_GOOGLE_AUTHORIZE_URL,
    googleTokenUrl: process.env.EXPO_PUBLIC_GOOGLE_TOKEN_URL,
    googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    // Android's account chooser asks for a token whose audience is the web client (sc-554); absent, Android keeps the sandbox.
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    googleAppLink: process.env.EXPO_PUBLIC_GOOGLE_APP_LINK,
    appleAuthorizeUrl: process.env.EXPO_PUBLIC_APPLE_AUTHORIZE_URL,
    appleTokenUrl: process.env.EXPO_PUBLIC_APPLE_TOKEN_URL,
    // The Expo push token is issued per EAS project (sc-19684); absent, the app registers no push.
    eas: { projectId: process.env.EAS_PROJECT_ID },
    appleClientId: process.env.EXPO_PUBLIC_APPLE_CLIENT_ID,
    appleServicesId: process.env.EXPO_PUBLIC_APPLE_SERVICES_ID,
    appleAppLink: process.env.EXPO_PUBLIC_APPLE_APP_LINK,
    appStoreId: process.env.EXPO_PUBLIC_APP_STORE_ID,
    relyingParty,
  },
};

export default withDoorLinkBeforeAndroid12(
  withPredictiveBackOnAndroid17(withAuthenticatorQueried(withFontScaleKept(config))),
  webLink?.host,
);
