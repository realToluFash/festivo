// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HomeEvents } from './HomeEvents.tsx';
import { HomeNeeds } from './HomeNeeds.tsx';
import type { Opens } from './homePlaces.ts';
import { HomeWeek } from './HomeWeek.tsx';
import { needsOf } from './todayHomeRules.ts';
import { speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  style?: unknown;
}

const device = vi.hoisted(() => ({ stacked: false, scale: 1 }));

vi.mock('react-native', () => {
  const flat = (style: unknown): object =>
    Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as object) ?? {});

  return {
    StyleSheet: { create: (styles: unknown) => styles },
    View: ({ children, testID, accessibilityLabel, style }: Drawn) => (
      <div
        data-testid={testID}
        aria-label={accessibilityLabel}
        data-wide={(flat(style) as { width?: unknown }).width}
        data-least={(flat(style) as { minWidth?: unknown }).minWidth}
      >
        {children}
      </div>
    ),
    useWindowDimensions: () => ({ fontScale: 1 }),
  };
});
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: Drawn) => <span>{children}</span>,
}));
vi.mock('../../components/Title.tsx', () => ({
  useMeasuredAt: (_size: number, words: readonly string[]) => ({
    widths: words.map(() => null),
    measure: null,
  }),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: ({ children, on }: Drawn & { on: boolean }) => <i data-first={on}>{children}</i>,
  CardHeading: ({ title, end }: { title: string; end?: ReactNode }) => (
    <header>
      {title}
      {end}
    </header>
  ),
  Chevron: () => null,
  Hairline: () => <hr />,
  JewelDisc: () => null,
  StageCard: ({ children, testID }: Drawn) => <section data-testid={testID}>{children}</section>,
  Words: ({ children }: Drawn) => <span>{children}</span>,
  useMarkSize: (size: number) => size,
  useStacked: () => device.stacked,
  useTextScale: () => device.scale,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, testID, accessibilityLabel, onPress }: Drawn) => (
    <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock('../WholeLine.tsx', () => ({
  Wording: ({ children }: Drawn) => <strong>{children}</strong>,
}));

const speech = speechIn('en');
const went = vi.fn();
const opens: Opens = {
  nodes: new Map(),
  from: () => () => undefined,
  event: (event, from) => went('event', event.id, from),
  need: (need) => went('need', need.key),
  run: () => undefined,
  events: () => went('events'),
  calendar: () => went('calendar'),
  create: () => undefined,
};
const box = document.createElement('div');
let root: Root;

const drawn = (name: string) =>
  box.querySelector<HTMLElement>(`[data-testid="demo.todayHome.${name}"]`);
const all = (name: string) => [
  ...box.querySelectorAll<HTMLElement>(`[data-testid^="demo.todayHome.${name}"]`),
];
const press = (name: string) => act(() => drawn(name)?.click());

function draw(state: StateName, Card: 'needs' | 'week' | 'events') {
  const { at, events } = STATES[state];
  const shown = { now: new Date(at), speech, opens };
  act(() =>
    root.render(
      Card === 'needs' ? (
        <HomeNeeds needs={needsOf(events, shown.now)} {...shown} />
      ) : Card === 'week' ? (
        <HomeWeek events={events} {...shown} />
      ) : (
        <HomeEvents events={events} {...shown} />
      ),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(device, { stacked: false, scale: 1 });
  went.mockClear();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('what needs you (sc-203809)', () => {
  it('has every row in sight under its group, each opening its own', () => {
    draw('planning', 'needs');
    const rows = all('need.');

    expect(all('needs.').map(({ textContent }) => textContent?.match(/^[A-Z7 ]+/u)?.[0])).toEqual([
      'OVERDUEG',
      'NEXT 7 DAYSS',
      'LATERG',
    ]);
    expect(rows).toHaveLength(4);
    act(() => rows[2]?.click());
    expect(went).toHaveBeenLastCalledWith('need', 'evt-wed-4.finalNumbers');
  });

  it('keeps its count round, as wide as the words are tall', () => {
    draw('planning', 'needs');
    expect(box.querySelector('header [data-least]')?.getAttribute('data-least')).toBe('22');
    device.scale = 3.571;
    draw('planning', 'needs');
    expect(box.querySelector('header [data-least]')?.getAttribute('data-least')).toBe('54');
  });

  it('says so where nothing does', () => {
    draw('quiet', 'needs');
    expect(drawn('needs')?.textContent).toBe('Needs youNothing needs you');
  });
});

describe('the next 7 days (sc-203809)', () => {
  const rowsUnder = (state: StateName) => {
    draw(state, 'week');

    return all('row.').map(({ textContent }) => textContent);
  };

  it('ends today’s rows with the line only where there is nothing left and nothing on', () => {
    expect(rowsUnder('oneDayEnded')).toHaveLength(1);
    expect(drawn('noMore')?.textContent).toBe('No more agenda items today');

    expect(rowsUnder('lastDayDue')).toHaveLength(2);
    expect(drawn('noMore')).toBeNull();

    expect(rowsUnder('lastDayLive').join()).toContain('wedding ends');
    expect(drawn('noMore')).toBeNull();
  });

  it('says today holds nothing where the week holds something', () => {
    draw('weekLine', 'week');
    expect(drawn('day.2026-11-15')?.textContent).toContain('Nothing today');
    expect(drawn('nextUp')).toBeNull();
  });

  it('offers what comes next where the whole week holds nothing', () => {
    draw('quiet', 'week');
    expect(drawn('week')?.textContent).toContain('Nothing on in the next 7 days');
    expect(all('day.')).toEqual([]);
    press('nextUp');
    expect(went).toHaveBeenLastCalledWith('event', 'evt-wed-4', 'nextUp');
  });

  it('writes on an event’s days, and leaves them bare once the text is large', () => {
    draw('live', 'week');
    expect(drawn('days.evt-wed-4')?.textContent).toBe('Adaeze & Tunde’s wedding· day 1 of 3');

    device.stacked = true;
    draw('live', 'week');
    expect(drawn('days.evt-wed-4')?.textContent).toBe('');
  });

  it('leads to the Calendar', () => {
    draw('planning', 'week');
    press('calendar');
    expect(went).toHaveBeenLastCalledWith('calendar');
  });
});

describe('your events (sc-203809)', () => {
  it('keeps a live event’s dot by the first line of words that run to several', () => {
    const atFirst = () =>
      drawn('event.evt-wed-4')?.querySelectorAll('[data-first="true"]').length ?? null;
    draw('live', 'events');
    expect(atFirst()).toBe(0);

    device.stacked = true;
    draw('live', 'events');
    expect(atFirst()).toBe(2);
  });

  it('opens each, the second one under way too', () => {
    draw('twoLive', 'events');
    expect(all('event.').map(({ textContent }) => textContent?.includes('Live'))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    press('event.evt-open-evening-1');
    expect(went).toHaveBeenLastCalledWith(
      'event',
      'evt-open-evening-1',
      'event.evt-open-evening-1',
    );
    press('allEvents');
    expect(went).toHaveBeenLastCalledWith('events');
  });

  it('draws a bar for a share, empty at nobody yet, and none for a count alone', () => {
    const filled = (state: StateName, id: string) => {
      draw(state, 'events');

      return drawn(`bar.${id}`)?.querySelector('[data-wide]')?.getAttribute('data-wide') ?? null;
    };

    expect(filled('beforeFirst', 'evt-wed-4')).toBe('0%');
    expect(filled('live', 'evt-party-2')).toBe('52%');
    expect(filled('oneDay', 'evt-open-evening-1')).toBeNull();
  });
});
