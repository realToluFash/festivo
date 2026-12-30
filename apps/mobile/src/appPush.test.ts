import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ registerPushTarget: vi.fn(async () => {}) }));
const device = vi.hoisted(() => ({ isDevice: true }));
const settings = vi.hoisted(() => ({
  easProjectId: 'project' as string | undefined,
  environment: 'development',
}));
const notifications = vi.hoisted(() => ({
  getPermissionsAsync: vi.fn(
    async (): Promise<{ granted: boolean; canAskAgain?: boolean; status: string }> => ({
      granted: true,
      status: 'granted',
    }),
  ),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true, status: 'granted' })),
  getExpoPushTokenAsync: vi.fn(async () => ({ data: 'ExponentPushToken[abc]' })),
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(async () => null),
  setNotificationCategoryAsync: vi.fn(async () => null),
  AndroidImportance: { HIGH: 5, LOW: 2 },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  getLastNotificationResponse: vi.fn((): unknown => null),
  clearLastNotificationResponse: vi.fn(),
  addNotificationResponseReceivedListener: vi.fn((listener: (response: unknown) => void) => {
    tapped.listener = listener;
    return { remove: tapped.remove };
  }),
}));
const tapped = vi.hoisted(() => ({
  listener: null as ((response: unknown) => void) | null,
  remove: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
const effects = vi.hoisted(() => ({ cleanups: [] as (() => void)[] }));
const stored = vi.hoisted(() => new Map<string, string>());
const platform = vi.hoisted(() => ({ OS: 'ios' }));
const screen = vi.hoisted(() => ({ width: 390, height: 844 }));
const appState = vi.hoisted(() => ({
  listener: null as ((state: string) => void) | null,
  remove: vi.fn(),
}));

const cards = vi.hoisted(() => ({ opened: vi.fn() }));

vi.mock('./api.ts', () => ({ api }));
vi.mock('./runOfShowCards.ts', () => ({
  RUN_OF_SHOW_CHANNEL: 'run_of_show',
  openedFromCard: cards.opened,
}));
vi.mock('./config.ts', () => ({ config: settings }));
vi.mock('expo-device', () => device);
vi.mock('expo-notifications', () => notifications);
vi.mock('expo-router', () => ({ router }));
const language = vi.hoisted(() => ({
  current: 'en',
  changed: null as (() => void) | null,
}));
vi.mock('i18next', () => ({
  default: {
    on: (_: string, listener: () => void) => {
      language.changed = listener;
    },
  },
  t: (key: string) => (language.current === 'en' ? key : `${language.current}:${key}`),
}));
vi.mock('react-native', () => ({
  Platform: platform,
  Dimensions: { get: () => screen },
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      appState.listener = listener;
      return { remove: appState.remove };
    },
  },
}));
vi.mock('react', () => ({
  useEffect: (effect: () => (() => void) | undefined) => {
    const cleanup = effect();
    if (cleanup != null) effects.cleanups.push(cleanup);
  },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void stored.set(key, value),
    removeItem: async (key: string) => void stored.delete(key),
  },
}));

const {
  followDevicePush,
  markPushAsked,
  pushAskDue,
  pushedPlace,
  registerAppPush,
  showPushInForeground,
  turnOnAppPush,
  turnOnPushFromSettings,
  usePushTaps,
} = await import('./appPush.ts');

function tap(
  place: unknown,
  actionIdentifier = notifications.DEFAULT_ACTION_IDENTIFIER,
  recipient = 'u1',
  silent = false,
) {
  return {
    actionIdentifier,
    notification: {
      request: { content: { data: { place, recipient, ...(silent ? { silent } : {}) } } },
    },
  };
}

function unmountAll(): void {
  effects.cleanups.splice(0).forEach((cleanup) => cleanup());
}

describe("the app's push (sc-3980)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    device.isDevice = true;
    settings.easProjectId = 'project';
    settings.environment = 'development';
    stored.clear();
    platform.OS = 'ios';
    screen.width = 390;
    screen.height = 844;
    language.current = 'en';
  });

  it('registers the Expo token for the project once push is allowed', async () => {
    await registerAppPush();

    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'project' });
    expect(api.registerPushTarget).toHaveBeenCalledWith({
      kind: 'expo',
      address: 'ExponentPushToken[abc]',
    });
  });

  it('makes the Event day channel on Android, which the API sends Event day pushes on (sc-13214)', async () => {
    await registerAppPush();
    expect(notifications.setNotificationChannelAsync).not.toHaveBeenCalled();

    platform.OS = 'android';
    await registerAppPush();

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith('event_day', {
      name: 'notificationSettings.category.event_day',
      importance: 5,
    });
  });

  it("makes the run-of-show card's own quiet channel on Android (sc-66580)", async () => {
    platform.OS = 'android';
    await registerAppPush();

    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith('run_of_show', {
      name: 'runOfShowCard.channel',
      importance: 2,
    });
  });

  it('registers nothing until push is allowed', async () => {
    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });

    await registerAppPush();

    expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(api.registerPushTarget).not.toHaveBeenCalled();
  });

  it('asks for no token without a project id, or on a simulator', async () => {
    settings.easProjectId = undefined;
    await registerAppPush();
    settings.easProjectId = 'project';
    device.isDevice = false;
    await registerAppPush();

    expect(notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(api.registerPushTarget).not.toHaveBeenCalled();
  });

  it('registers a token on an Android emulator in a QA build only (sc-147507)', async () => {
    device.isDevice = false;
    platform.OS = 'android';
    settings.environment = 'qa';
    await registerAppPush();
    expect(api.registerPushTarget).toHaveBeenCalledTimes(1);

    api.registerPushTarget.mockClear();
    settings.environment = 'production';
    await registerAppPush();
    settings.environment = 'qa';
    settings.easProjectId = undefined;
    await registerAppPush();

    expect(api.registerPushTarget).not.toHaveBeenCalled();
  });

  it('registers no token on an iOS simulator, even in a QA build (sc-147507)', async () => {
    device.isDevice = false;
    platform.OS = 'ios';
    settings.environment = 'qa';
    await registerAppPush();

    expect(api.registerPushTarget).not.toHaveBeenCalled();
  });

  it('offers the ask on every check until it is answered, then never on this device (sc-110164)', async () => {
    notifications.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
      status: 'undetermined',
    });

    expect(await pushAskDue()).toBe(true);
    expect(await pushAskDue()).toBe(true);
    await markPushAsked();
    expect(await pushAskDue()).toBe(false);

    notifications.getPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
  });

  it('in a QA build asks on a simulator without a project id, and still registers no token', async () => {
    settings.environment = 'qa';
    settings.easProjectId = undefined;
    device.isDevice = false;
    notifications.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
      status: 'undetermined',
    });

    expect(await pushAskDue()).toBe(true);
    await registerAppPush();
    expect(api.registerPushTarget).not.toHaveBeenCalled();

    notifications.getPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
  });

  it('offers no ask once the phone has answered, either way', async () => {
    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });
    expect(await pushAskDue()).toBe(false);

    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: true,
      canAskAgain: true,
      status: 'granted',
    });
    expect(await pushAskDue()).toBe(false);
  });

  it('offers the ask on a fresh Android install, which reports denied while the alert can still appear', async () => {
    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: true,
      status: 'denied',
    });
    expect(await pushAskDue()).toBe(true);
  });

  it('calls push blocked only once the phone has refused it', async () => {
    const said: string[] = [];
    const phones = [
      { status: 'denied', canAskAgain: false },
      { status: 'granted', canAskAgain: true },
      { status: 'undetermined', canAskAgain: true },
      { status: 'denied', canAskAgain: true },
    ];
    for (const { status, canAskAgain } of phones) {
      notifications.getPermissionsAsync.mockResolvedValueOnce({
        granted: status === 'granted',
        canAskAgain,
        status,
      });
      const before = said.length;
      const stop = followDevicePush((state) => said.push(state));
      await vi.waitFor(() => expect(said).toHaveLength(before + 1));
      stop();
    }

    expect(said).toEqual(['blocked', 'allowed', 'notAsked', 'notAsked']);
  });

  it('calls push blocked on a simulator in a QA build, and not in any other build', async () => {
    device.isDevice = false;
    const said: string[] = [];

    settings.environment = 'development';
    const stopOther = followDevicePush((state) => said.push(state));
    await vi.waitFor(() => expect(said).toEqual(['allowed']));
    stopOther();

    settings.environment = 'qa';
    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });
    const stop = followDevicePush((state) => said.push(state));
    await vi.waitFor(() => expect(said).toEqual(['allowed', 'blocked']));
    stop();
  });

  it('reads push again on the way back to the app, and registers the token once it is allowed', async () => {
    const said: string[] = [];
    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });
    const stop = followDevicePush((state) => said.push(state));
    await vi.waitFor(() => expect(said).toEqual(['blocked']));

    notifications.getPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });
    appState.listener?.('background');
    appState.listener?.('active');
    await vi.waitFor(() => expect(said).toEqual(['blocked', 'blocked']));
    expect(api.registerPushTarget).not.toHaveBeenCalled();

    appState.listener?.('active');
    await vi.waitFor(() => expect(said).toEqual(['blocked', 'blocked', 'allowed']));
    await vi.waitFor(() =>
      expect(api.registerPushTarget).toHaveBeenCalledWith({
        kind: 'expo',
        address: 'ExponentPushToken[abc]',
      }),
    );

    stop();
    expect(appState.remove).toHaveBeenCalled();
  });

  it('registers no token on the way back when push was already allowed', async () => {
    const said: string[] = [];
    followDevicePush((state) => said.push(state));
    await vi.waitFor(() => expect(said).toEqual(['allowed']));
    appState.listener?.('active');
    await vi.waitFor(() => expect(said).toEqual(['allowed', 'allowed']));

    expect(api.registerPushTarget).not.toHaveBeenCalled();
  });

  it('registers the token once Turn on is allowed, and nothing after a block', async () => {
    await turnOnAppPush();
    expect(api.registerPushTarget).toHaveBeenCalledTimes(1);

    notifications.requestPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      status: 'denied',
    });
    await turnOnAppPush();
    expect(api.registerPushTarget).toHaveBeenCalledTimes(1);
  });

  describe("Settings' Turn on push (sc-113227)", () => {
    const unasked = { granted: false, canAskAgain: true, status: 'denied' };
    const allowed = { granted: true, canAskAgain: true, status: 'granted' };

    it('after Not now still reads as not asked, so Settings keeps its way back', async () => {
      notifications.getPermissionsAsync.mockResolvedValueOnce(unasked);
      await markPushAsked();
      const said: string[] = [];
      const stop = followDevicePush((state) => said.push(state));

      await vi.waitFor(() => expect(said).toEqual(['notAsked']));
      stop();
    });

    it('after Allow reads allowed, registers, and the bell asks no more', async () => {
      notifications.getPermissionsAsync.mockResolvedValueOnce(unasked);
      const said: string[] = [];
      const stop = followDevicePush((state) => said.push(state));
      await vi.waitFor(() => expect(said).toEqual(['notAsked']));
      notifications.getPermissionsAsync.mockResolvedValue(allowed);

      await turnOnPushFromSettings();

      await vi.waitFor(() => expect(said).toEqual(['notAsked', 'allowed']));
      expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
      await new Promise((settled) => setTimeout(settled));
      expect(api.registerPushTarget).toHaveBeenCalledTimes(1);
      notifications.getPermissionsAsync.mockResolvedValue(unasked);
      expect(await pushAskDue()).toBe(false);
      notifications.getPermissionsAsync.mockResolvedValue(allowed);
      stop();
    });

    it.each(['before', 'after'])(
      'registers once when iOS comes back to the app %s the alert’s answer arrives',
      async (order) => {
        notifications.getPermissionsAsync.mockResolvedValueOnce(unasked);
        const said: string[] = [];
        const stop = followDevicePush((state) => said.push(state));
        await vi.waitFor(() => expect(said).toEqual(['notAsked']));
        notifications.getPermissionsAsync.mockResolvedValue(allowed);
        notifications.requestPermissionsAsync.mockImplementationOnce(async () => {
          if (order === 'before') {
            appState.listener?.('active');
            await new Promise((settled) => setTimeout(settled));
          }
          return { granted: true, status: 'granted' };
        });

        const turningOn = turnOnPushFromSettings();
        await turningOn;
        if (order === 'after') appState.listener?.('active');
        await new Promise((settled) => setTimeout(settled));

        expect(said.at(-1)).toBe('allowed');
        expect(api.registerPushTarget).toHaveBeenCalledTimes(1);
        stop();
      },
    );

    it("after Don't allow reads blocked while Android could still ask, and the bell asks no more", async () => {
      notifications.getPermissionsAsync.mockResolvedValue(unasked);
      notifications.requestPermissionsAsync.mockResolvedValueOnce({
        granted: false,
        status: 'denied',
      });
      const said: string[] = [];
      const stop = followDevicePush((state) => said.push(state));
      await vi.waitFor(() => expect(said).toEqual(['notAsked']));

      await turnOnPushFromSettings();

      await vi.waitFor(() => expect(said).toEqual(['notAsked', 'blocked']));
      expect(api.registerPushTarget).not.toHaveBeenCalled();
      expect(await pushAskDue()).toBe(false);
      stop();
      notifications.getPermissionsAsync.mockResolvedValue(allowed);
    });

    it('forgets a refusal once push is allowed in the phone’s settings', async () => {
      notifications.requestPermissionsAsync.mockResolvedValueOnce({
        granted: false,
        status: 'denied',
      });
      await turnOnAppPush();
      const said: string[] = [];
      const stop = followDevicePush((state) => said.push(state));
      await vi.waitFor(() => expect(said).toEqual(['allowed']));
      notifications.getPermissionsAsync.mockResolvedValueOnce(unasked);
      appState.listener?.('active');

      await vi.waitFor(() => expect(said).toEqual(['allowed', 'notAsked']));
      stop();
    });
  });

  it('shows a push that arrives with the app open, without a sound or a badge', async () => {
    showPushInForeground();

    const { handleNotification } = notifications.setNotificationHandler.mock.calls[0]?.[0] as {
      handleNotification: () => Promise<unknown>;
    };
    expect(await handleNotification()).toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  it('lists a run-of-show card that arrives with the app open, without a banner (sc-66580)', async () => {
    showPushInForeground();

    const { handleNotification } = notifications.setNotificationHandler.mock.calls[0]?.[0] as {
      handleNotification: (notification: unknown) => Promise<unknown>;
    };
    expect(await handleNotification({ request: { content: { data: { silent: true } } } })).toEqual({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  it("opens a tapped card's track on the night, from the card (sc-66580)", () => {
    usePushTaps('u1');

    tapped.listener?.(tap('/app/events/e1/schedule?track=2026-11-20%7C', undefined, 'u1', true));

    expect(router.push).toHaveBeenCalledWith('/events/e1/night?track=2026-11-20%7C');
    expect(cards.opened).toHaveBeenCalledWith('e1');
    unmountAll();
  });

  it("opens a tapped push's own screen, and the bell when the app has none", () => {
    expect(pushedPlace(tap('/app/events/e1') as never)).toBe('/events/e1');
    expect(pushedPlace(tap('/app/account/notifications') as never)).toBe('/settings/notifications');
    expect(pushedPlace(tap('/app/guests/g1') as never)).toBe('/notifications');
    expect(pushedPlace(tap(undefined) as never)).toBe('/notifications');
  });

  it("gives S3 its Can't make it button, opening the app after Face ID when locked (sc-112423)", async () => {
    await registerAppPush();

    expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledWith('shift_reminder', [
      {
        identifier: 'cant_make_it',
        buttonTitle: 'myNight.cantMakeIt.press',
        options: { opensAppToForeground: true, isAuthenticationRequired: true },
      },
    ]);
  });

  it("words S3's button again in the app's new language, registering no token again (sc-112423)", async () => {
    platform.OS = 'android';
    language.current = 'fr';
    language.changed?.();
    await vi.waitFor(() => expect(notifications.setNotificationCategoryAsync).toHaveBeenCalled());

    expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledWith('shift_reminder', [
      expect.objectContaining({ buttonTitle: 'fr:myNight.cantMakeIt.press' }),
    ]);
    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith('event_day', {
      name: 'fr:notificationSettings.category.event_day',
      importance: 5,
    });
    expect(api.registerPushTarget).not.toHaveBeenCalled();
  });

  it("leaves S3's button as it is on a language change before push is allowed (sc-112423)", async () => {
    notifications.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'denied' });

    language.changed?.();
    await vi.waitFor(() => expect(notifications.getPermissionsAsync).toHaveBeenCalled());
    await Promise.resolve();

    expect(notifications.setNotificationCategoryAsync).not.toHaveBeenCalled();
  });

  it("opens Your night from S3's Can't make it, asking, and from its tap without (sc-112423)", () => {
    usePushTaps('u1');

    tapped.listener?.(tap('/app/events/e1/my-night?day=2027-03-06', 'cant_make_it'));
    tapped.listener?.(tap('/app/events/e1/my-night?day=2027-03-06'));

    expect(router.push).toHaveBeenNthCalledWith(1, '/events/e1/my-night?day=2027-03-06&ask=1');
    expect(router.push).toHaveBeenNthCalledWith(2, '/events/e1/my-night?day=2027-03-06');
    unmountAll();
  });

  it("opens nothing from S3's Can't make it on a push for another account (sc-112423)", () => {
    usePushTaps('u1');

    tapped.listener?.(
      tap('/app/events/e1/my-night?day=2027-03-06', 'cant_make_it', 'someone-else'),
    );

    expect(router.push).not.toHaveBeenCalled();
    unmountAll();
  });

  it("holds S3's Can't make it through sign-in, then asks (sc-112423)", () => {
    notifications.getLastNotificationResponse.mockReturnValueOnce(
      tap('/app/events/e1/my-night?day=2027-03-06', 'cant_make_it'),
    );
    usePushTaps(undefined);
    expect(router.push).not.toHaveBeenCalled();
    unmountAll();

    usePushTaps('u1');
    expect(router.push).toHaveBeenCalledWith('/events/e1/my-night?day=2027-03-06&ask=1');
    unmountAll();
  });

  it("opens the organiser's Can't make it push on the Staff area on a tablet and on Overview on a phone (sc-112423)", () => {
    expect(pushedPlace(tap('/app/events/e1/staff') as never)).toBe('/events/e1');

    screen.width = 834;
    screen.height = 1194;
    expect(pushedPlace(tap('/app/events/e1/staff') as never)).toBe('/events/e1?area=staff');
  });

  it('routes a tap once, however many frames are on the stack, and stops with the last', () => {
    usePushTaps('u1');
    usePushTaps('u1');

    expect(notifications.addNotificationResponseReceivedListener).toHaveBeenCalledTimes(1);
    tapped.listener?.(tap('/app/events/e1'));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/events/e1');

    effects.cleanups.pop()?.();
    expect(tapped.remove).not.toHaveBeenCalled();
    unmountAll();
    expect(tapped.remove).toHaveBeenCalledTimes(1);
  });

  it('opens the push that launched the app, once, and ignores its other actions', () => {
    notifications.getLastNotificationResponse.mockReturnValueOnce(tap('/app/events/e2'));
    usePushTaps('u1');

    expect(router.push).toHaveBeenCalledWith('/events/e2');
    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);

    tapped.listener?.(tap('/app/events/e3', 'expo.modules.notifications.actions.DISMISSED'));
    expect(router.push).toHaveBeenCalledTimes(1);
    unmountAll();
  });

  it('drops a tap on a push sent to somebody else, and clears it', () => {
    notifications.getLastNotificationResponse.mockReturnValueOnce(
      tap('/app/events/e2', undefined, 'someone-else'),
    );
    usePushTaps('u1');

    expect(router.push).not.toHaveBeenCalled();
    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
    unmountAll();
  });

  it('holds the push that launched the app until the account is known', () => {
    notifications.getLastNotificationResponse.mockReturnValueOnce(tap('/app/events/e4'));
    usePushTaps(undefined);
    expect(router.push).not.toHaveBeenCalled();
    unmountAll();

    usePushTaps('u1');
    expect(router.push).toHaveBeenCalledWith('/events/e4');
    unmountAll();
  });
});
