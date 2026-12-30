// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Opens, useHomePlaces } from './homePlaces.ts';
import { needsOf } from './todayHomeRules.ts';
import { PLANNING } from './todayHomeSample.ts';

const nav = vi.hoisted(() => ({
  went: [] as string[],
  shown: () => undefined as (() => void) | undefined,
  reader: vi.fn(),
  keys: vi.fn(),
}));

vi.mock('expo-router', () => ({
  router: {
    push: (href: string) => nav.went.push(href),
    replace: (href: string) => nav.went.push(href),
  },
  useFocusEffect: (shown: () => (() => void) | undefined) => {
    nav.shown = shown;
  },
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 50 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: nav.reader,
  moveKeysBack: nav.keys,
}));

let opens: Opens;
const MORNING = new Date('2026-10-24T09:41:00+01:00');
const clock = { current: MORNING };
function Page({ phone }: { phone: boolean }) {
  const held = useHomePlaces(phone, 'late', clock);
  useEffect(() => {
    opens = held;
  });

  return null;
}

const node = (name: string) => ({ name }) as unknown as ViewInstance;
const need = needsOf(PLANNING, new Date('2026-10-24T09:41:00+01:00'))[0]!;
let root: Root;

const comesBack = () => {
  nav.shown();
  vi.advanceTimersByTime(50);
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  nav.went = [];
  nav.reader.mockClear();
  nav.keys.mockClear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('where Today leads, and back (sc-203809)', () => {
  it('has the reader on the row that was pressed once the page is back, once', () => {
    act(() => root.render(<Page phone />));
    const row = node('row');
    opens.from(`need.${need.key}`)(row);

    comesBack();
    expect(nav.reader).not.toHaveBeenCalled();

    opens.need(need);
    expect(nav.went).toEqual([`/demo/events/${need.event.id}?from=today&pushed=1`]);
    comesBack();
    expect(nav.reader).toHaveBeenCalledExactlyOnceWith(row);
    comesBack();
    expect(nav.reader).toHaveBeenCalledOnce();
  });

  it('has the keyboard there on an iPad, and nowhere if the row is gone', () => {
    act(() => root.render(<Page phone={false} />));
    const [event] = PLANNING;
    const row = node('row');
    opens.from('event.one')(row);
    opens.event(event!, 'event.one');
    comesBack();
    expect(nav.keys).toHaveBeenLastCalledWith(row);

    opens.event(event!, 'event.one');
    opens.from('event.one')(null);
    comesBack();
    expect(nav.keys).toHaveBeenLastCalledWith(null);
    expect(opens.nodes.size).toBe(0);
  });

  it('opens the wedding’s approved Overview at the stage the page’s hour is in', () => {
    act(() => root.render(<Page phone />));
    const wedding = PLANNING.find(({ id }) => id === 'evt-wed-4')!;
    opens.event(wedding, 'event.wedding');
    clock.current = new Date(wedding.startsAt);
    opens.event(wedding, 'event.wedding');
    clock.current = MORNING;

    expect(nav.went).toEqual([
      '/demo/overview-stages?state=planning',
      '/demo/overview-stages?state=day',
    ]);
  });

  it('opens the Run view at once, as this Today has it at this hour, and has the reader on the button again', () => {
    act(() => root.render(<Page phone />));
    const button = node('now');
    opens.from('now')(button);
    clock.current = new Date('2026-11-05T20:44:00Z');
    opens.run(
      PLANNING.find(({ id }) => id === 'evt-wed-4')!,
      'now',
    );
    clock.current = MORNING;

    expect(nav.went).toEqual([
      '/demo/run-view?today=late&event=evt-wed-4&at=2026-11-05T20%3A44%3A00.000Z',
    ]);
    comesBack();
    expect(nav.reader).toHaveBeenCalledExactlyOnceWith(button);
  });

  it('opens New event, which goes back to Today, and has the reader on the button again', () => {
    act(() => root.render(<Page phone />));
    const button = node('create');
    opens.from('create')(button);
    opens.create('create');
    expect(nav.went).toEqual(['/demo/new-event?from=today']);
    comesBack();
    expect(nav.reader).toHaveBeenCalledExactlyOnceWith(button);
  });

  it('keeps one ref a row, so that a page drawn again does not place it anew', () => {
    act(() => root.render(<Page phone />));
    expect(opens.from('event.one')).toBe(opens.from('event.one'));
    expect(opens.from('event.one')).not.toBe(opens.from('event.two'));
  });
});
