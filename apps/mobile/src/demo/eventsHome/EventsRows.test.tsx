// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { speechIn } from '../todayHome/todayHomeSpeech.ts';
import { EventsCard, type OnPage } from './EventsCard.tsx';
import { type Listed, cueOf, figuresOf, homeOf, rowStepOf, stepOf } from './eventsHomeRules.ts';
import { type StateName, startOf } from './eventsHomeStates.ts';
import { cueAsOf, keptAt, knownUntil, readOf } from './eventsHomeReads.ts';
import type { Goes } from './eventsPlaces.ts';
import { EventsRow } from './EventsRows.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  weight?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
}

const device = vi.hoisted(() => ({ said: [] as string[] }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, testID, accessibilityLabel }: Drawn) => (
    <div data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    useReadOut: (words: string | null) =>
      useEffect(() => {
        if (words != null) device.said.push(words);
      }, [words]),
  };
});
vi.mock('../../components/Title.tsx', () => ({ MeasuredWords: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ jewelled: () => ({}) }));
vi.mock('../overviewStages/StageCover.tsx', () => ({ CoverShapes: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => {
  const Words = ({ children, testID, weight }: Drawn) => (
    <span data-testid={testID} data-weight={weight}>
      {children}
    </span>
  );

  return {
    AtFirstLine: ({ children }: Drawn) => children,
    Chevron: () => null,
    Hairline: () => null,
    PillWords: Words,
    Words,
    useMarkSize: (size: number) => size,
    useStacked: () => false,
  };
});
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, testID, accessibilityLabel, onPress }: Drawn) => (
    <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
  useWholeRow: () => () => undefined,
}));
vi.mock('../todayHome/HomeParts.tsx', () => ({
  EventMark: () => null,
  StatePill: ({ children }: Drawn) => <em>{children}</em>,
  across: () => ({}),
}));
vi.mock('../WholeLine.tsx', () => ({
  Wording: ({ children }: Drawn) => <strong>{children}</strong>,
}));

const SPEECH = speechIn('en');
const box = document.createElement('div');
let root: Root;

const goes = {
  nodes: new Map(),
  from: () => () => undefined,
  event: vi.fn(),
  replies: vi.fn(),
  step: vi.fn(),
  enquiries: vi.fn(),
} satisfies Goes;

function at(state: StateName) {
  const { events, at: when, reads, can } = startOf(state);
  const now = new Date(when);
  const home = homeOf(events, now, 'en-GB');
  const find = (id: string): Listed => {
    const found = [...home.upcoming, ...home.drafts, ...home.past].find((one) => one.id === id);
    if (found == null) throw new Error(`no ${id}`);

    return found;
  };
  const on = (event: Listed, lead: boolean): OnPage => {
    const [runs, people] = [readOf(reads, `runs.${event.id}`), readOf(reads, `people.${event.id}`)];
    const cue = cueOf(event, knownUntil(runs, now), now, can);

    return {
      cue,
      cueOld: cueAsOf(runs, now),
      step: cue == null ? (lead ? stepOf : rowStepOf)(event, now, can) : null,
      figures: figuresOf(event, knownUntil(people, now), can),
      countOld: keptAt(people),
    };
  };

  return { now, home, find, on };
}

const drawRow = (state: StateName, id: string, query: string | null = null) => {
  const { now, find, on } = at(state);
  const event = find(id);
  act(() =>
    root.render(
      <EventsRow
        event={event}
        on={on(event, false)}
        among={query == null ? 'tab' : 'results'}
        wide={false}
        speech={SPEECH}
        {...{ query, now, goes }}
      />,
    ),
  );

  return event;
};
const drawCard = (state: StateName) => {
  const { now, home, on } = at(state);
  const [event] = home.upcoming;
  if (event == null) throw new Error('nothing upcoming');
  act(() =>
    root.render(
      <EventsCard
        event={event}
        on={on(event, true)}
        wide={false}
        speech={SPEECH}
        {...{ now, goes }}
      />,
    ),
  );

  return event;
};
const drawn = (name: string) =>
  box.querySelector<HTMLElement>(`[data-testid="demo.eventsHome.${name}"]`);
const bold = () =>
  [...box.querySelectorAll('[data-weight="bold"]')].map(({ textContent }) => textContent);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.said = [];
  Object.values(goes).forEach(
    (way) => typeof way === 'function' && vi.isMockFunction(way) && way.mockClear(),
  );
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('a row a search finds (sc-204075)', () => {
  it('has the match in bold in the name and in the venue, and never in the city', () => {
    drawRow('searchNames', 'evt-party-2', 'lucia');
    expect(bold()).toEqual(['Lucia']);

    drawRow('searchNames', 'evt-party-2', 'london');
    expect(bold()).toEqual([]);

    drawRow('searchNames', 'evt-party-2', 'end-of');
    expect(bold()).toEqual(['end-of']);
  });

  it('is read by its whole name, with where it stands', () => {
    const { name } = drawRow('searchNames', 'evt-party-2', 'end-of');
    expect(drawn('row.evt-party-2.open')?.getAttribute('aria-label')).toMatch(
      new RegExp(`^${name}, Published, Saturday 28 Nov, Villa Lucia, London$`, 'u'),
    );
  });
});

describe('what a row leads to (sc-204075)', () => {
  it('opens the event from itself, and its guests from each of their counts', () => {
    const event = drawRow('upcomingTab', 'evt-wed-4');
    act(() => drawn('row.evt-wed-4.open')?.click());
    expect(goes.event).toHaveBeenCalledWith(event, 'event.evt-wed-4');
    act(() => drawn('waiting.evt-wed-4')?.click());
    expect(goes.replies).toHaveBeenCalledWith(event, 'waiting', expect.any(String));
    expect(goes.event).toHaveBeenCalledOnce();
  });

  it('gives an automatic step in words alone', () => {
    drawRow('upcomingTab', 'evt-wed-4');
    expect(drawn('step.evt-wed-4')?.tagName).toBe('DIV');
    expect(drawn('step.evt-wed-4')?.getAttribute('aria-label')).toBe(
      'Next up: Picks close · today',
    );
  });
});

describe('an event under way (sc-204075)', () => {
  it('has both cues on its card and one on its row, and who has arrived', () => {
    drawCard('nowAndNext');
    expect(drawn('cue.evt-wed-4')?.textContent).toMatch(/Now · Welcome drinks.*Next · /u);
    expect(drawn('arrivals.evt-wed-4')?.textContent).toBe('41 of 118 arrived');

    drawRow('twoOn', 'evt-halden-dinner-1');
    expect(drawn('cue.evt-halden-dinner-1')?.textContent).toMatch(/^Now · /u);
    expect(drawn('cue.evt-halden-dinner-1')?.textContent).not.toContain('Next · ');
  });

  it('says how old each of the two is by its own read, and announces the cue’s once', () => {
    drawCard('offlineTwo');
    expect(drawn('cue.evt-wed-4.old')?.textContent).toBe('Offline · as of 19:11');
    expect(drawn('arrivals.evt-wed-4')?.textContent).toContain('Arrivals as of 19:08');
    drawCard('offlineTwo');
    expect(device.said).toEqual(['Adaeze & Tunde’s wedding. Offline · as of 19:11']);
  });

  it('goes back to the Timeline’s step where its run of show has not been read, and says nothing of it', () => {
    drawCard('programmeNotRead');
    expect(drawn('cue.evt-wed-4')).toBeNull();
    expect(drawn('card.step')).not.toBeNull();
    expect(box.textContent).not.toContain('Offline');
  });
});
