import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
import i18next, { t } from 'i18next';
import { AppState, Dimensions, Platform } from 'react-native';

import { api } from './api.ts';
import { config } from './config.ts';
import { CANT_MAKE_IT_ACTION, SHIFT_REMINDER_ACTIONS } from './kit/cantMakeIt.ts';
import { appPlace, askingAt, withNotice } from './kit/notificationPlace.ts';
import { devicePush, type DevicePush } from './kit/pushDevice.ts';
import { classifyLayout, isTablet } from './layout/classify.ts';
import { openFromOutside } from './openSheets.ts';
import { RUN_OF_SHOW_CHANNEL, openedFromCard } from './runOfShowCards.ts';

const ASKED = 'soirely.pushAsked';
const REFUSED = 'soirely.pushRefused';

/** A real phone, or a QA build on an Android emulator, whose Google Play image can hold an FCM token (sc-147507). An iOS simulator cannot: its push needs the APNs key. */
function mayHoldPushToken(): boolean {
  if (config.easProjectId == null) return false;

  return Device.isDevice || (config.environment === 'qa' && Platform.OS === 'android');
}

/** Run on every signed-in load: a push target ends with the session it was registered under (sc-3980). */
export async function registerAppPush(): Promise<void> {
  const projectId = config.easProjectId;
  if (projectId == null || !mayHoldPushToken()) return;

  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return;

  await nameThePushes();

  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });

  await api.registerPushTarget({ kind: 'expo', address: data });
}

/** The words the phone shows for the app's pushes outside the app, in the app's language: set at each registration and again when the language changes (sc-112423). */
async function nameThePushes(): Promise<void> {
  // The API sends Event day pushes on this channel.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('event_day', {
      name: t('notificationSettings.category.event_day'),
      importance: AndroidImportance.HIGH,
    });
    // The run-of-show card's: no sound and no pop-up (sc-66580).
    await Notifications.setNotificationChannelAsync(RUN_OF_SHOW_CHANNEL, {
      name: t('runOfShowCard.channel'),
      importance: AndroidImportance.LOW,
    });
  }

  // S3's one button (sc-112423): Face ID first when locked on an iPhone, as the run-of-show card's.
  await Notifications.setNotificationCategoryAsync(SHIFT_REMINDER_ACTIONS, [
    {
      identifier: CANT_MAKE_IT_ACTION,
      buttonTitle: t('myNight.cantMakeIt.press'),
      options: { opensAppToForeground: true, isAuthenticationRequired: true },
    },
  ]);
}

async function renameThePushes(): Promise<void> {
  if (!mayHoldPushToken()) return;
  if ((await Notifications.getPermissionsAsync()).granted) await nameThePushes();
}

i18next.on('languageChanged', () => void renameThePushes().catch(() => {}));

/** A QA build asks on a simulator without a project id, so the banners can be tested there; only a device registers a token. */
function canAsk(): boolean {
  if (config.environment === 'qa') return true;

  return Device.isDevice && config.easProjectId != null;
}

/** Whether the bell offers push on this opening: the system's alert can still appear, and the card has had no answer here. */
export async function pushAskDue(): Promise<boolean> {
  if (!canAsk()) return false;

  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted || !canAskAgain) return false;

  return (await AsyncStorage.getItem(ASKED).catch(() => null)) == null;
}

async function readDevicePush(): Promise<{ state: DevicePush; granted: boolean }> {
  if (!Device.isDevice && config.environment !== 'qa') return { state: 'allowed', granted: false };

  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted) await AsyncStorage.removeItem(REFUSED).catch(() => {});
  const refused = !granted && (await AsyncStorage.getItem(REFUSED).catch(() => null)) != null;

  return { state: devicePush({ granted, canAskAgain, refused, offers: canAsk() }), granted };
}

const followers = new Set<(allowedByAsk: boolean) => void>();
let asking = false;

/** Read again each time the app comes back, so push allowed in the phone's settings registers its token then rather than at the next cold start. */
export function followDevicePush(onDevice: (state: DevicePush) => void): () => void {
  let stopped = false;
  let granted: boolean | null = null;
  let reads = 0;

  const check = (): void => {
    const read = ++reads;
    void readDevicePush().then(
      (now) => {
        // The alert's own return to the app can start a read before its refusal is kept.
        if (stopped || read !== reads) return;
        if (now.granted && granted === false && !asking) void registerAppPush().catch(() => {});
        granted = now.granted;
        onDevice(now.state);
      },
      () => undefined,
    );
  };

  const answered = (allowedByAsk: boolean): void => {
    if (allowedByAsk) granted = true;
    check();
  };

  check();
  followers.add(answered);
  const back = AppState.addEventListener('change', (state) => {
    if (state === 'active') check();
  });

  return () => {
    stopped = true;
    followers.delete(answered);
    back.remove();
  };
}

/** Per device, on an answer only: a card spent unanswered leaves an iPhone no way to push, as iOS Settings has no row until the app asks (sc-110164). */
export async function markPushAsked(): Promise<void> {
  await AsyncStorage.setItem(ASKED, new Date().toISOString()).catch(() => {});
}

/** Turn on: the OS alert, then the token once it is allowed. */
export async function turnOnAppPush(): Promise<void> {
  asking = true;
  const { granted } = await Notifications.requestPermissionsAsync().finally(() => {
    asking = false;
  });
  if (!granted) await AsyncStorage.setItem(REFUSED, new Date().toISOString()).catch(() => {});
  followers.forEach((answered) => answered(granted));
  if (granted) await registerAppPush();
}

/** Settings › Notifications' Turn on push: it answers the bell's card too, whatever the alert says (sc-113227). */
export async function turnOnPushFromSettings(): Promise<void> {
  await markPushAsked();
  await turnOnAppPush();
}

/** A push that arrives with the app open still shows, quietly: the bell counts the same item. A run-of-show card goes to the list alone (sc-66580). */
export function showPushInForeground(): void {
  Notifications.setNotificationHandler({
    handleNotification: async (notification?: Notifications.Notification) => ({
      shouldShowBanner: notification?.request.content.data?.silent !== true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/** The server sends the web's path; a place the app has no screen for opens the bell. S3's Can't make it opens Your night asking (sc-112423). */
export function pushedPlace(response: Notifications.NotificationResponse): Href {
  const place: unknown = response.notification.request.content.data?.place;
  const tablet = isTablet(classifyLayout(Dimensions.get('screen')));
  const opens = withNotice(
    appPlace(typeof place === 'string' ? place : null, tablet) ?? '/notifications',
    response.notification.request.content.title,
  );

  return response.actionIdentifier === CANT_MAKE_IT_ACTION ? askingAt(opens) : opens;
}

let frames = 0;
let taps: { remove: () => void } | null = null;
let signedInAs: string | undefined;
let held: Notifications.NotificationResponse | null = null;

function openPushed(response: Notifications.NotificationResponse): void {
  const action = response.actionIdentifier;
  if (action !== Notifications.DEFAULT_ACTION_IDENTIFIER && action !== CANT_MAKE_IT_ACTION) return;
  if (signedInAs == null) {
    held = response;
    return;
  }
  Notifications.clearLastNotificationResponse();
  if (response.notification.request.content.data?.recipient !== signedInAs) return;
  const place = pushedPlace(response);
  const night = typeof place === 'string' ? /^\/events\/([^/?#]+)\/night/.exec(place) : null;
  if (response.notification.request.content.data?.silent === true && night?.[1] != null)
    openedFromCard(night[1]);
  // A form holding a change asks first, and the place then takes the discarded form's place (sc-82245).
  openFromOutside(String(place), (discarding) =>
    discarding ? router.dismissTo(place) : router.push(place),
  );
}

/** In the signed-in frame, so a tap that launched the app opens once the account is known; every screen has a frame, and they share one listener. */
export function usePushTaps(userId: string | undefined): void {
  useEffect(() => {
    signedInAs = userId;
    if (userId == null || held == null) return;
    const launchedBy = held;
    held = null;
    openPushed(launchedBy);
  }, [userId]);

  useEffect(() => {
    frames += 1;
    if (frames === 1) {
      const launchedBy = Notifications.getLastNotificationResponse();
      if (launchedBy != null) openPushed(launchedBy);
      taps = Notifications.addNotificationResponseReceivedListener(openPushed);
    }

    return () => {
      frames -= 1;
      if (frames > 0) return;
      taps?.remove();
      taps = null;
    };
  }, []);
}
