import { afterEach, describe, expect, it, vi } from 'vitest';

import { redirectSystemPath } from '../app/+native-intent.tsx';
import { dropHeldScreen, sessionAccepted, sessionRefused, takeHeldScreen } from './heldScreen.ts';
import { holdLeaving, keptEditing } from './leaveHeld.ts';
import { awaitReturn } from './providerReturn.ts';

const router = vi.hoisted(() => ({ dismissTo: vi.fn() }));
const session = vi.hoisted(() => ({ held: true, access: null as string | null }));
const checkSession = vi.hoisted(() => vi.fn());

vi.mock('expo-router', () => ({ router }));
vi.mock('./api.ts', () => ({ checkSession }));
vi.mock('./tokens.ts', () => ({
  holdsSession: async () => session.held,
  tokens: { access: () => session.access },
}));

const link = { path: 'soirely://events/e1?area=guests', initial: false };

describe('a link while a form holds a change (sc-82245)', () => {
  let release = () => {};

  afterEach(() => {
    release();
    router.dismissTo.mockClear();
  });

  it('opens as it always has when nothing holds it', async () => {
    await expect(redirectSystemPath(link)).resolves.toBe(link.path);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('opens the app’s first link without asking', async () => {
    release = holdLeaving(() => {
      throw new Error('asked');
    });

    await expect(redirectSystemPath({ ...link, initial: true })).resolves.toBe(link.path);
  });

  it('kept editing: the link opens nothing', async () => {
    release = holdLeaving(() => keptEditing());

    await expect(redirectSystemPath(link)).resolves.toBeNull();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('discarded: the form shuts, then the app goes where the link points', async () => {
    const order: string[] = [];
    router.dismissTo.mockImplementation((href: string) => order.push(`went ${href}`));
    release = holdLeaving(
      (go) => go(),
      () => {},
      () => order.push('closed'),
    );

    await expect(redirectSystemPath(link)).resolves.toBeNull();
    expect(order).toEqual(['closed', 'went /events/e1?area=guests']);
  });
});

describe('a link opened signed out (sc-149971)', () => {
  afterEach(() => {
    session.held = true;
    takeHeldScreen();
  });

  it('launching, opens Welcome and holds a screen that needs an account', async () => {
    session.held = false;

    await expect(
      redirectSystemPath({
        path: 'soirely://events/e1/my-night?day=2026-12-11&ask=1',
        initial: true,
      }),
    ).resolves.toBe('/');
    expect(takeHeldScreen()).toBe('/events/e1/my-night?day=2026-12-11&ask=1');
  });

  it('with the app open, leaves the screen on show and holds the link behind it', async () => {
    session.held = false;

    await expect(
      redirectSystemPath({ path: 'soirely://due/r1', initial: false }),
    ).resolves.toBeNull();
    expect(takeHeldScreen()).toBe('/due/r1');
  });

  it('holds nothing for a screen the app does not have', async () => {
    session.held = false;

    await expect(redirectSystemPath({ path: 'soirely://nowhere', initial: true })).resolves.toBe(
      '/',
    );
    expect(takeHeldScreen()).toBeNull();
  });

  it('opens a screen a stranger may see as it is, without asking for a session', () => {
    session.held = false;

    expect(redirectSystemPath({ path: 'soirely://join/abc', initial: true })).toBe(
      'soirely://join/abc',
    );
    expect(takeHeldScreen()).toBeNull();
  });

  it('signed in, holds nothing', async () => {
    await expect(redirectSystemPath({ path: 'soirely://calendar', initial: true })).resolves.toBe(
      'soirely://calendar',
    );
    expect(takeHeldScreen()).toBeNull();
  });
});

describe('a link opened on a stored session (sc-150336)', () => {
  afterEach(() => {
    dropHeldScreen();
    session.access = null;
    checkSession.mockClear();
  });

  it.each([true, false])(
    'opens its screen, and holds the link when the API refuses the session (launching: %s)',
    async (initial) => {
      const path = 'soirely://events/e1/my-night?day=2026-12-11&ask=1';

      await expect(redirectSystemPath({ path, initial })).resolves.toBe(path);
      sessionRefused();

      expect(takeHeldScreen()).toBe('/events/e1/my-night?day=2026-12-11&ask=1');
    },
  );

  it('holds nothing once the API has accepted the session', async () => {
    await redirectSystemPath({ path: 'soirely://notifications', initial: true });
    sessionAccepted();
    sessionRefused();

    expect(takeHeldScreen()).toBeNull();
  });

  it('holds nothing for a screen a stranger may see', async () => {
    await redirectSystemPath({ path: 'soirely://welcome', initial: true });
    sessionRefused();

    expect(takeHeldScreen()).toBeNull();
  });

  it('launching, leaves asking the API to launch', async () => {
    await redirectSystemPath({ path: 'soirely://notifications', initial: true });

    expect(checkSession).not.toHaveBeenCalled();
  });

  it('with the app open, asks the API about the session at once', async () => {
    session.access = 'an-access-token';

    await redirectSystemPath({ path: 'soirely://settings/personalisation', initial: false });

    expect(checkSession).toHaveBeenCalledOnce();
  });
});

describe('a provider’s App Link while its attempt waits on it (sc-135116)', () => {
  const google = 'https://app.soirely.test/oauth/google/app';
  let release = () => {};

  afterEach(() => release());

  it('opens nothing over Confirm it’s you: the attempt reads the link itself', () => {
    release = awaitReturn(google);

    expect(redirectSystemPath({ path: `${google}?handle=abc123`, initial: false })).toBeNull();
  });

  it('opens its screen as before once the attempt has finished', async () => {
    awaitReturn(google)();

    expect(redirectSystemPath({ path: `${google}?handle=abc123`, initial: false })).toBe(
      `${google}?handle=abc123`,
    );
  });

  it('leaves another link as it was while the attempt waits', async () => {
    release = awaitReturn(google);

    await expect(redirectSystemPath(link)).resolves.toBe(link.path);
  });
});

describe('a single sign-on return while its attempt waits on it (sc-173226)', () => {
  it('holds an active SSO return while letting ordinary app links through', async () => {
    const callback = 'soirely://sign-in/sso';
    const intent = { path: callback, initial: false };
    const settings = 'soirely://settings/sign-in-rules';
    const release = awaitReturn(callback);

    try {
      expect(redirectSystemPath(intent)).toBeNull();
      expect(redirectSystemPath({ ...intent, path: `${callback}?handle=h1` })).toBeNull();
      await expect(redirectSystemPath({ path: settings, initial: false })).resolves.toBe(settings);
    } finally {
      release();
    }

    await expect(redirectSystemPath(intent)).resolves.toBe(intent.path);
  });
});
