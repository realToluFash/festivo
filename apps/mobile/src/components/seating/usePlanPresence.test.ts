import { BEAT_MS, type OwnChoice, realtimeTopic } from '@soirely/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../../followTopic.ts';

interface EffectSlot {
  deps: readonly unknown[] | undefined;
  cleanup?: (() => void) | undefined;
}

const held = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  queued: [] as (() => void)[],
  dirty: false,
  appState: null as ((next: string) => void) | null,
  follower: null as TopicFollower | null,
  topics: null as string | readonly string[] | null,
  lines: 0,
  reconnects: 0,
  refusals: 0,
  refused: false,
  sendFails: false,
  sent: [] as (OwnChoice | null)[],
  heard: [] as string[],
  listing: [] as unknown[],
}));

function same(was: readonly unknown[] | undefined, now: readonly unknown[] | undefined): boolean {
  return (
    was != null && now != null && was.length === now.length && was.every((one, i) => one === now[i])
  );
}

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useState: <T>(initial: T) => {
    const slot = held.at++;
    if (!(slot in held.slots)) held.slots[slot] = initial;

    return [
      held.slots[slot],
      (next: T | ((was: T) => T)) => {
        const was = held.slots[slot] as T;
        const now = typeof next === 'function' ? (next as (was: T) => T)(was) : next;
        if (now === was) return;
        held.slots[slot] = now;
        held.dirty = true;
      },
    ];
  },
  useRef: <T>(initial: T) => {
    const slot = held.at++;
    if (!(slot in held.slots)) held.slots[slot] = { current: initial };

    return held.slots[slot];
  },
  useCallback: <T>(callback: T, deps: readonly unknown[]) => {
    const slot = held.at++;
    const was = held.slots[slot] as { deps: readonly unknown[]; callback: T } | undefined;
    if (was != null && same(was.deps, deps)) return was.callback;
    held.slots[slot] = { deps, callback };

    return callback;
  },
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
    const slot = held.at++;
    const was = held.slots[slot] as EffectSlot | undefined;
    if (was != null && same(was.deps, deps)) return;
    const now: EffectSlot = { deps };
    held.slots[slot] = now;
    held.queued.push(() => {
      was?.cleanup?.();
      now.cleanup = effect() ?? undefined;
    });
  },
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_type: 'change', listener: (next: string) => void) => {
      held.appState = listener;

      return { remove: () => (held.appState = null) };
    },
  },
}));
const t = (key: string, words?: { name?: string }) => `${key} ${words?.name ?? ''}`.trim();
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'en' } }) }));
vi.mock('../../i18n/index.ts', () => ({ useShownLanguage: () => 'en' }));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ account: { id: 'u_me' } }) }));
vi.mock('../../config.ts', () => ({ config: { mercureUrl: 'https://hub.test/mercure' } }));
vi.mock('../ReadOut.tsx', () => ({
  readOut: (said: string) => {
    held.heard.push(said);
  },
}));
vi.mock('../../api.ts', () => ({
  api: {
    seatingSubscription: () =>
      held.refused
        ? Promise.reject(new Error('refused'))
        : Promise.resolve({ token: 'token', expiresAt: '2099-01-01T00:00:00Z' }),
    sayHereOnPlan: () => Promise.resolve(),
    chooseOnPlan: (_eventId: string, chosen: OwnChoice | null) => {
      held.sent.push(chosen);

      return held.sendFails ? Promise.reject(new TypeError('Network failed')) : Promise.resolve();
    },
  },
}));
vi.mock('../../followTopic.ts', () => ({
  followTopic: (topics: string | readonly string[], follower: TopicFollower) => {
    held.topics = topics;
    held.follower = follower;
    held.lines += 1;

    return {
      following: true,
      stop: () => (held.follower = null),
      reconnect: () => (held.reconnects += 1),
      refused: () => (held.refusals += 1),
    };
  },
}));

const { usePlanPresence: planPresence, usePlanLive: planLive } =
  await import('./usePlanPresence.ts');

const TOPIC = realtimeTopic('EventSeating', 'e1');
const TABLE: OwnChoice = { kind: 'table', id: 't1', chair: null };

let editor = true;
const planHeard: unknown[] = [];
let gaps = 0;
const live = {
  heard: (heard: unknown) => planHeard.push(heard),
  gap: () => (gaps += 1),
};
let shown: ReturnType<typeof planPresence>;

/** Runs the hook as React would: again after every state change, with each effect whose dependencies changed. */
function render(): void {
  for (let pass = 0; pass < 20; pass += 1) {
    held.at = 0;
    held.dirty = false;
    shown = planPresence('e1', editor, live);
    const queued = held.queued.splice(0);
    queued.forEach((run) => run());
    if (!held.dirty && held.queued.length === 0) return;
  }
  throw new Error('the hook never settled');
}

function unmount(): void {
  for (const slot of held.slots) (slot as Partial<EffectSlot> | undefined)?.cleanup?.();
  held.slots = [];
}

async function settled(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  render();
}

function subscription(userId: string, name: string, active = true, extra = {}) {
  return {
    type: 'Subscription',
    topic: TOPIC,
    subscriber: `urn:${userId}`,
    active,
    payload: { userId, name, editor: true, ...extra },
  };
}

function hear(update: unknown): void {
  held.follower?.onData(JSON.stringify(update));
  render();
}

async function open(list: unknown[] = []): Promise<void> {
  held.listing = list;
  const subscription = await held.follower?.subscribe();
  held.follower?.onToken?.(subscription?.token ?? '');
  held.follower?.onGap();
  await settled();
}

describe('a tablet planner on the seating plan (sc-60716)', () => {
  beforeEach(() => {
    editor = true;
    held.slots = [];
    held.lines = 0;
    held.reconnects = 0;
    held.refusals = 0;
    held.refused = false;
    held.sendFails = false;
    held.sent = [];
    held.heard = [];
    held.listing = [];
    planHeard.length = 0;
    gaps = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ subscriptions: held.listing }) }),
      ),
    );
    render();
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('sees a colleague who has the plan open, and hears them arrive', async () => {
    await open([subscription('u_me', 'Me'), subscription('u_kemi', 'Kemi Adeyemi')]);

    expect(shown.people.map((one) => one.name)).toEqual(['Kemi Adeyemi']);

    hear(subscription('u_priya', 'Priya Shah'));
    await settled();

    expect(shown.people.map((one) => one.name)).toEqual(['Kemi Adeyemi', 'Priya Shah']);
    expect(held.heard).toContain('seating.joinedPlan Priya Shah');
  });

  it('outlines what a colleague chose, and removes it when they clear it', async () => {
    await open([subscription('u_kemi', 'Kemi Adeyemi')]);

    hear({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });
    expect(shown.rings['t1']?.map((ring) => ring.name)).toEqual(['Kemi Adeyemi']);

    hear({ userId: 'u_kemi', chosen: null });
    expect(shown.rings).toEqual({});
  });

  it('tells colleagues what the planner chose and that they cleared it, each once', async () => {
    await open();

    shown.tell(TABLE);
    shown.tell(TABLE);
    shown.tell(null);

    expect(held.sent).toEqual([TABLE, null]);
  });

  it('tells a viewer’s choice to nobody', async () => {
    unmount();
    editor = false;
    render();
    await open();

    shown.tell(TABLE);
    shown.tell(null);

    expect(held.sent).toEqual([]);
  });

  it('tells its choice again once the plan is listed, and when a colleague arrives', async () => {
    shown.tell(TABLE);
    held.sent = [];

    await open([subscription('u_kemi', 'Kemi Adeyemi')]);
    expect(held.sent).toEqual([TABLE]);

    hear(subscription('u_priya', 'Priya Shah'));
    expect(held.sent).toEqual([TABLE, TABLE]);
  });

  it('keeps its choice when its role changes mid-session, and tells it once the line opens', async () => {
    unmount();
    editor = false;
    render();
    await open();
    shown.tell(TABLE);

    editor = true;
    render();
    await open();

    expect(held.sent).toEqual([TABLE]);
  });

  it('sends a choice whose send failed again at the next beat', async () => {
    vi.useFakeTimers();
    unmount();
    render();
    await open();
    held.sendFails = true;
    shown.tell(TABLE);
    await vi.advanceTimersByTimeAsync(0);
    held.sendFails = false;

    await vi.advanceTimersByTimeAsync(BEAT_MS);

    expect(held.sent).toEqual([TABLE, TABLE]);
  });

  it('says it is reconnecting once its subscription is refused, not while first opening', async () => {
    expect(shown.lost).toBe(false);

    held.refused = true;
    await held.follower?.subscribe().catch(() => undefined);
    await settled();

    expect(shown.lost).toBe(true);
  });

  it('hides everyone while the line is down, and shows who is here now once it opens again', async () => {
    await open([subscription('u_kemi', 'Kemi Adeyemi')]);
    hear({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });

    held.follower?.onDrop?.();
    render();
    expect([shown.lost, shown.rings]).toEqual([true, {}]);

    await open([subscription('u_priya', 'Priya Shah')]);
    expect(shown.lost).toBe(false);
    expect(shown.people.map((one) => one.name)).toEqual(['Priya Shah']);
    expect(shown.rings).toEqual({});
  });

  it('leaves the plan in the background and comes back to it in front (pm, 17 Nov 2026)', async () => {
    await open([subscription('u_kemi', 'Kemi Adeyemi')]);
    expect(held.lines).toBe(1);

    held.appState?.('background');
    render();
    expect(held.follower).toBeNull();
    expect(shown.people).toEqual([]);

    held.appState?.('active');
    render();
    expect(held.lines).toBe(2);
    await open([subscription('u_kemi', 'Kemi Adeyemi')]);
    expect(shown.people.map((one) => one.name)).toEqual(['Kemi Adeyemi']);
  });

  it('subscribes as the app comes back to the front, not a render later (sc-133063)', async () => {
    await open([subscription('u_kemi', 'Kemi Adeyemi')]);
    held.appState?.('background');

    held.appState?.('active');

    expect(held.lines).toBe(2);
  });

  it('reads who is here on the line’s token though another view was asked to subscribe (sc-212279)', async () => {
    held.listing = [subscription('u_kemi', 'Kemi Adeyemi')];

    held.follower?.onToken?.('shared');
    held.follower?.onGap();
    await settled();

    expect(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.headers).toEqual({
      Authorization: 'Bearer shared',
    });
    expect(shown.people.map((one) => one.name)).toEqual(['Kemi Adeyemi']);
  });

  it('asks the line for a fresh token when the hub refuses the one it read with (sc-212279)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 401 } as Response);

    await open();

    expect(shown.lost).toBe(true);
    expect(held.refusals).toBe(1);
  });

  it('leaves the plan when Seating closes', async () => {
    await open();

    unmount();

    expect(held.follower).toBeNull();
  });

  it('carries no email address in anything it sends or shows', async () => {
    await open([subscription('u_kemi', 'Kemi Adeyemi', true, { email: 'kemi@example.com' })]);
    hear({ userId: 'u_kemi', chosen: { kind: 'seat', id: 's1', chair: null } });
    shown.tell({ kind: 'table', id: 't1', chair: 2 });

    const everything = JSON.stringify([held.sent, shown.people, shown.rings, held.heard]);
    expect(everything).not.toContain('@');
    expect(everything).toContain('Kemi Adeyemi');
  });

  it('hands a colleague’s change to the plan, and keeps presence to itself (sc-5034)', async () => {
    await open([subscription('u_kemi', 'Kemi Adeyemi')]);
    hear(subscription('u_priya', 'Priya Shah'));
    hear({ measurementSystem: 'metric', plan: null });

    expect(planHeard).toEqual([
      { kind: 'seating', seating: { measurementSystem: 'metric', plan: null } },
    ]);
  });

  it('asks the plan to be read again at every line that opens, when a change may have been missed (sc-5034)', async () => {
    await open();

    expect(gaps).toBe(1);
  });
});

describe('a phone planner on the seating plan (sc-5034)', () => {
  let following = true;

  function renderLive(): void {
    for (let pass = 0; pass < 20; pass += 1) {
      held.at = 0;
      held.dirty = false;
      planLive('e1', following, live);
      const queued = held.queued.splice(0);
      queued.forEach((run) => run());
      if (!held.dirty && held.queued.length === 0) return;
    }
    throw new Error('the hook never settled');
  }

  beforeEach(() => {
    following = true;
    held.slots = [];
    held.lines = 0;
    held.follower = null;
    held.topics = null;
    held.sent = [];
    planHeard.length = 0;
    gaps = 0;
    held.appState?.('active');
    renderLive();
  });

  afterEach(() => {
    unmount();
  });

  it('follows the plan’s seating topic alone, telling nobody what it chose', () => {
    expect(held.lines).toBe(1);
    expect(held.topics).toBe(TOPIC);
    expect(held.sent).toEqual([]);
  });

  it('lands a colleague’s plan on the screen', () => {
    held.follower?.onData(JSON.stringify({ measurementSystem: 'metric', plan: null }));

    expect(planHeard).toEqual([
      { kind: 'seating', seating: { measurementSystem: 'metric', plan: null } },
    ]);
  });

  it('reads the plan again when the line opens again after a drop, as a change may have been missed', () => {
    held.follower?.onGap();

    expect(gaps).toBe(1);
  });

  it('follows nothing on a tablet, whose presence line carries the changes', () => {
    unmount();
    held.lines = 0;
    following = false;
    renderLive();

    expect(held.lines).toBe(0);
  });

  it('follows the topic again as the app comes back to the front, not a render later (sc-133063)', () => {
    held.appState?.('background');

    held.appState?.('active');

    expect(held.lines).toBe(2);
  });

  it('leaves the topic in the background and follows it again in front', () => {
    held.appState?.('background');
    renderLive();
    expect(held.follower).toBeNull();

    held.appState?.('active');
    renderLive();
    expect(held.lines).toBe(2);
  });
});
