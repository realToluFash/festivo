// @vitest-environment jsdom
import { type ReactNode, act, useContext, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TitleCap } from '../../components/Text.tsx';
import { HomeFolded } from './HomeFolded.tsx';
import { HomeNow } from './HomeNow.tsx';
import type { Opens } from './homePlaces.ts';
import { panelOf } from './todayHomeRules.ts';
import { speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  accessible?: boolean;
  accessibilityElementsHidden?: boolean;
  pointerEvents?: string;
  onPress?: () => void;
  onLayout?: (event: object) => void;
}

const device = vi.hoisted(() => ({ stacked: false }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, testID, accessibilityLabel }: Drawn) => (
    <div data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({
  default: ({ testID }: Drawn) => <i data-testid={testID} />,
  Circle: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../BandPlace.tsx', () => ({ useBandNeeds: () => undefined }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: ({ children }: Drawn) => children,
  Words: ({ children, numberOfLines }: Drawn & { numberOfLines?: number }) => (
    <span data-lines={numberOfLines} data-cap={useContext(TitleCap)}>
      {children}
    </span>
  ),
  useMarkSize: (size: number) => size,
  useStacked: () => device.stacked,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, testID, onLayout, ...press }: Drawn) => {
    useEffect(() => onLayout?.({ nativeEvent: { layout: { height: 181 } } }));

    return (
      <button
        data-testid={testID}
        aria-label={press.accessibilityLabel}
        aria-hidden={press.accessible === false || press.accessibilityElementsHidden === true}
        data-takes={press.pointerEvents}
        onClick={press.onPress}
      >
        {children}
      </button>
    );
  },
}));
vi.mock('../WholeLine.tsx', () => ({
  Wording: ({ children }: Drawn) => <strong>{children}</strong>,
}));
vi.mock('./HomeParts.tsx', () => ({
  EventMark: () => null,
  unheard: { accessibilityElementsHidden: true },
}));

const speech = speechIn('en');
const went = vi.fn();
const opens = {
  from: () => () => undefined,
  event: (event) => went('event', event.id),
  run: (event) => went('run', event.id),
} as Partial<Opens> as Opens;
const box = document.createElement('div');
let root: Root;

const drawn = (name: string) => box.querySelector<HTMLElement>(`[data-testid$="${name}"]`);

function draw(state: StateName, { phone = true, asOf = null as string | null } = {}) {
  const now = new Date(STATES[state].at);
  const panel = panelOf(STATES[state].events, now);
  if (panel == null) throw new Error(`Nothing is on in ${state}.`);
  act(() => root.render(<HomeNow {...{ panel, now, phone, asOf, speech, opens }} />));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.stacked = false;
  went.mockClear();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('what is on now (sc-203809)', () => {
  it('gives a phone the stops’ hours, and an iPad their names under them', () => {
    draw('live');
    expect(drawn('strip')?.textContent).toBe('PLANNED18:0019:3019:5020:3020:4521:05');

    draw('live', { phone: false });
    expect(drawn('strip')?.textContent).toContain('19:30Grand entrance');
  });

  it('names the stops on a phone where there are only two', () => {
    draw('allDone');
    expect(drawn('strip')?.textContent).toMatch(/^PLANNED13:00Family lunch16:00/u);
  });

  it('stands each stop beside its name once the text is large, on a phone too', () => {
    device.stacked = true;
    draw('live');
    expect(drawn('strip')?.textContent).toContain('18:00 Welcome drinks19:30 Grand entrance');
  });

  it('draws the ring for a share, and only the count where nobody is down as coming', () => {
    draw('live');
    expect(drawn('ring')).not.toBeNull();
    expect(drawn('arrivals')?.textContent).toBe('41 of 118arrived');

    draw('oneDay');
    expect(drawn('ring')).toBeNull();
    expect(drawn('arrivals')?.textContent).toBe('37arrived');
  });

  it('keeps the hour that is expected in one piece beside the one that was planned', () => {
    draw('late');
    expect(drawn('now.next')?.textContent).toBe('NEXTFirst dancePlanned 20:30, about\u00a020:42');
  });

  it('opens the run of show, or the event where there is none', () => {
    draw('live');
    act(() => drawn('now.open')?.click());
    expect(went).toHaveBeenLastCalledWith('run', 'evt-wed-4');

    draw('oneDay');
    act(() => drawn('now.open')?.click());
    expect(went).toHaveBeenLastCalledWith('event', 'evt-open-evening-1');
  });

  it('says when it was last read while there is no connection', () => {
    draw('offline');
    expect(drawn('now.offline')).toBeNull();

    draw('offline', { asOf: 'Offline · as of 18:07' });
    expect(drawn('now.offline')?.textContent).toBe('Offline · as of 18:07');
  });

  it('puts the place in the day’s pill on an iPad, and on a phone where it is all there is', () => {
    draw('live');
    expect(box.textContent).not.toContain('The Ashcombe Rooms');
    draw('live', { phone: false });
    expect(box.textContent).toContain('Day 1 of 3 · The Ashcombe Rooms, London');
    draw('oneDay');
    expect(box.textContent).toContain('Ire Events studio, London');
  });
});

describe('the same, folded under the bar (sc-203809)', () => {
  const onTall = vi.fn();
  const fold = (state: StateName, up = true) => {
    const now = new Date(STATES[state].at);
    const panel = panelOf(STATES[state].events, now);
    if (panel == null) throw new Error(`Nothing is on in ${state}.`);
    const onPress = () => went('up');
    act(() =>
      root.render(<HomeFolded {...{ up, panel, now, phone: true, speech, onPress, onTall }} />),
    );
  };

  it('keeps the cue to one line, and to two once the text is large', () => {
    fold('foldedLong');
    expect(box.querySelector('[data-lines="2"]')).toBeNull();

    device.stacked = true;
    fold('foldedLong');
    expect(box.querySelector('[data-lines="2"]')?.textContent).toMatch(/^Now · Welcome drinks/u);
  });

  it('stops its words at twice the size of its cue, since it stays in sight', () => {
    fold('foldedNow');
    expect(drawn('folded')?.querySelector('span')?.dataset['cap']).toBe('30');
  });

  it('is there unseen before that for its height alone', () => {
    fold('foldedNow', false);
    expect(onTall).toHaveBeenLastCalledWith(181);
    expect(drawn('folded')).toBeNull();
    const line = box.querySelector('button');
    expect([line?.ariaHidden, line?.dataset['takes']]).toEqual(['true', 'none']);

    fold('foldedNow');
    expect(drawn('folded')?.ariaHidden).toBe('false');
    expect(drawn('folded')?.dataset['takes']).toBe('auto');
  });

  it('goes back up, and says all of itself first', () => {
    fold('foldedNow');
    expect(drawn('folded')?.getAttribute('aria-label')).toBe(
      'Adaeze & Tunde’s wedding. Now: Welcome drinks, until 19:00.',
    );
    act(() => drawn('folded')?.click());
    expect(went).toHaveBeenLastCalledWith('up');
  });
});
