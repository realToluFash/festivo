import { readFileSync } from 'node:fs';
import type { Membership, OrganisationEvent, StaffEntry } from '@soirely/api-client';
import { staffTimes } from '@soirely/domain';
import { createInstance } from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../i18n/locales/en.json';
import { rowLine } from '../../kit/staffRoster.ts';
import { useOpened as openedEvent } from '../useOpened.ts';

type Effect = () => void | (() => void);
type EffectSlot = { deps: readonly unknown[] | undefined; stop?: (() => void) | void };

const hooks = vi.hoisted(() => ({
  slot: 0,
  values: [] as unknown[],
  effects: new Map<number, EffectSlot>(),
  pending: [] as (() => void)[],
  focused: true,
  event: vi.fn<(id: string) => Promise<OrganisationEvent>>(),
  watch: vi.fn((load: Promise<OrganisationEvent>) => load),
  appState: { currentState: 'active' },
}));

vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const at = hooks.slot++;
    if (!(at in hooks.values)) hooks.values[at] = initial;
    return [
      hooks.values[at],
      (next: unknown) => {
        hooks.values[at] = typeof next === 'function' ? next(hooks.values[at]) : next;
      },
    ];
  },
  useRef: (current: unknown) => (hooks.values[hooks.slot++] ??= { current }),
  useCallback: (callback: unknown, deps: readonly unknown[]) => {
    const at = hooks.slot++;
    const was = hooks.values[at] as { callback: unknown; deps: readonly unknown[] } | undefined;
    if (was != null && deps.every((dep, i) => Object.is(dep, was.deps[i]))) return was.callback;
    hooks.values[at] = { callback, deps };
    return callback;
  },
  useEffect: (effect: Effect, deps?: readonly unknown[]) => schedule(effect, deps),
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (effect: Effect) =>
    schedule(() => (hooks.focused ? effect() : undefined), [effect, hooks.focused]),
}));
vi.mock('react-native', () => ({ AppState: hooks.appState }));
vi.mock('../../api.ts', () => ({ api: { event: hooks.event } }));
vi.mock('../../offline.ts', () => ({
  useOffline: () => ({ watch: hooks.watch, freshen: vi.fn(), stale: null, refreshing: false }),
}));
vi.mock('../../leaveHeld.ts', () => ({ failedReadKeepsPage: () => false }));

function schedule(effect: Effect, deps?: readonly unknown[]): void {
  const at = hooks.slot++;
  const was = hooks.effects.get(at);
  if (was?.deps != null && deps?.every((dep, i) => Object.is(dep, was.deps?.[i]))) return;
  hooks.pending.push(() => {
    was?.stop?.();
    hooks.effects.set(at, { deps, stop: effect() });
  });
}

const organisation = { id: 'org-1' } as Membership;
const short = {
  id: 'event-1',
  organisationId: organisation.id,
  timeZone: 'Europe/London',
  startsAt: '2026-10-17T14:00:00+01:00',
  endsAt: '2026-10-18T13:59:00+01:00',
  permissions: ['staff.read'],
} as OrganisationEvent;
const long = { ...short, endsAt: '2026-10-18T14:00:00+01:00' };
const shifts = [
  {
    id: 'shift-1',
    startsAt: '2026-10-17T22:00:00+01:00',
    endsAt: '2026-10-18T02:00:00+01:00',
    cantMakeIt: false,
  },
];
const person = { shifts, job: { name: 'Bar' }, station: { name: 'Bar' } } as StaffEntry;
const words = createInstance();
const t = await words.init({ lng: 'en', resources: { en: { translation: en } } });

function render(staffOpen = true) {
  hooks.slot = 0;
  const opened = openedEvent(short.id, true, organisation, false, () => {}, vi.fn(), [], staffOpen);
  hooks.pending.splice(0).forEach((run) => run());
  return opened;
}

function line() {
  const opened = render();
  if (opened.kind !== 'loaded') throw new Error('Expected the event to stay open');
  return rowLine(t, person, staffTimes(opened.event, shifts, 'en-GB'));
}

describe('live event hours on the phone and tablet Staff roster (sc-197123, sc-198015)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hooks.event.mockReset().mockResolvedValue(short);
    hooks.watch.mockClear();
    hooks.values = [];
    hooks.focused = true;
    hooks.appState.currentState = 'active';
  });

  afterEach(() => {
    for (const { stop } of hooks.effects.values()) stop?.();
    hooks.effects.clear();
    vi.useRealTimers();
  });

  it('gives the strip, notices and roster the same event', () => {
    const screen = readFileSync(new URL('../EventScreen.tsx', import.meta.url), 'utf8');
    const roster = readFileSync(new URL('./StaffRosterList.tsx', import.meta.url), 'utf8');
    const staff = screen.slice(screen.indexOf('testID="events.area.staff"'));
    expect(screen).toMatch(/signedIn\.organisations,\s+area === 'staff',\s+\);/);
    expect(staff).toContain('<EventStrip event={event}');
    expect(staff).toContain('when={event}');
    expect(roster).toContain('noticeClock(when, locale)');
    expect(roster).toContain('const rosterClock = staffTimes(when, seen.shifts, locale);');
    expect(roster).toContain('const line = rowLine(t, entry, rosterClock);');
    expect(roster).not.toContain('api.event(');
  });

  it('adds and removes the row dates on the next quiet read', async () => {
    render();
    await vi.advanceTimersByTimeAsync(0);
    expect(line()).toBe('Bar · Bar · 22:00 to 02:00');

    hooks.event.mockResolvedValueOnce(long);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(line()).toBe('Bar · Bar · Sat 17 Oct, 22:00 to Sun 18 Oct, 02:00');

    await vi.advanceTimersByTimeAsync(5_000);
    expect(line()).toBe('Bar · Bar · 22:00 to 02:00');
    expect(hooks.watch).toHaveBeenCalledTimes(1);
  });

  it('keeps newer event hours when an earlier poll resolves after a reload or save', async () => {
    render();
    await vi.advanceTimersByTimeAsync(0);
    render();
    const earlier = Promise.withResolvers<OrganisationEvent>();
    hooks.event.mockReturnValueOnce(earlier.promise);
    await vi.advanceTimersByTimeAsync(5_000);

    render().reload();
    render();
    await vi.advanceTimersByTimeAsync(0);
    earlier.resolve(long);
    await vi.advanceTimersByTimeAsync(0);
    expect(line()).toBe('Bar · Bar · 22:00 to 02:00');

    const beforeSave = Promise.withResolvers<OrganisationEvent>();
    hooks.event.mockReturnValueOnce(beforeSave.promise);
    await vi.advanceTimersByTimeAsync(5_000);
    render().change(long);
    beforeSave.resolve(short);
    await vi.advanceTimersByTimeAsync(0);
    expect(line()).toBe('Bar · Bar · Sat 17 Oct, 22:00 to Sun 18 Oct, 02:00');
  });

  it('polls only while Staff is focused and the app is in the foreground', async () => {
    render(false);
    await vi.advanceTimersByTimeAsync(0);
    render(false);
    await vi.advanceTimersByTimeAsync(5_000);

    hooks.focused = false;
    render();
    await vi.advanceTimersByTimeAsync(5_000);
    hooks.focused = true;
    hooks.appState.currentState = 'background';
    render();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(hooks.event).toHaveBeenCalledTimes(1);

    hooks.appState.currentState = 'active';
    await vi.advanceTimersByTimeAsync(5_000);
    expect(hooks.event).toHaveBeenCalledTimes(2);
  });

  it('does not poll event hours without roster access', async () => {
    hooks.event.mockResolvedValue({ ...short, permissions: [] });

    render();
    await vi.advanceTimersByTimeAsync(0);
    render();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(hooks.event).toHaveBeenCalledTimes(1);
  });
});
