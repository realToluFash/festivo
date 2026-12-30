// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Opens } from './homePlaces.ts';
import { HomeSide } from './HomeSide.tsx';
import { speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  numberOfLines?: number;
  size?: number;
  onPress?: () => void;
}

const device = vi.hoisted(() => ({ fontScale: 1 }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: Drawn) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: device.fontScale }),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ looking: { role: 'Owner' } }),
}));
vi.mock('../../components/sideFit.tsx', () => ({
  useSideFit: (text: string) => ({ size: 60 - text.length / 10, measure: null }),
}));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children, numberOfLines, size }: Drawn) => (
    <span data-lines={numberOfLines} data-size={size}>
      {children}
    </span>
  ),
}));
vi.mock('../../components/TodaySidebar.tsx', () => ({
  SidebarColumn: ({ children }: Drawn) => children,
  SidebarFoot: () => null,
  SidebarHead: () => null,
  SidebarPlace: () => null,
  SidebarPlaces: () => null,
}));
vi.mock('../../components/todayShell.ts', () => ({
  TodayShellProvider: ({ children }: Drawn) => children,
}));
vi.mock('../demoShell.ts', () => ({ demoShell: () => null }));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, testID, accessibilityLabel, onPress }: Drawn) => (
    <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock('../search/SearchHeader.tsx', () => ({ openSearch: vi.fn() }));
vi.mock('../TopBars.tsx', () => ({ TopOrganisation: () => null }));
vi.mock('./HomeParts.tsx', () => ({ EventMark: () => null }));
vi.mock('./homePlaces.ts', () => ({ BESIDE: 'side.' }));

const went = vi.fn();
const opens = {
  from: () => () => undefined,
  event: ({ id }: { id: string }, from: string) => went(id, from),
} as unknown as Opens;
const box = document.createElement('div');
let root: Root;

const rows = () => [...box.querySelectorAll<HTMLElement>('button')];
const draw = (state: StateName) =>
  act(() =>
    root.render(
      <HomeSide
        events={STATES[state].events}
        now={new Date(STATES[state].at)}
        speech={speechIn('en')}
        opens={opens}
      />,
    ),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.fontScale = 1;
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('your events beside the page (sc-203809)', () => {
  it('has a name on two lines at most, and on as many as it takes once the text is larger', () => {
    draw('crowded');
    const lines = () => rows().map((row) => row.querySelector('span')?.dataset['lines']);
    expect(lines()).toEqual(['2', '2', '2', '2']);

    device.fontScale = 1.2;
    draw('crowded');
    expect(lines()).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('writes every name at one size, however long each is', () => {
    device.fontScale = 3.1;
    draw('live');
    const sizes = rows().map((row) => row.querySelector('span')?.dataset['size']);
    expect(sizes).toHaveLength(4);
    expect(new Set(sizes).size).toBe(1);
  });

  it('says a name whole and opens it, and drops an event once it is over', () => {
    draw('lastDayLive');
    expect(rows().map((row) => row.getAttribute('aria-label'))).toEqual([
      'Ire Events open evening',
      'Ire Events end-of-year party',
      'Bisi & Kola’s engagement',
    ]);
    act(() => rows()[0]?.click());
    expect(went).toHaveBeenCalledWith('evt-open-evening-1', 'side.evt-open-evening-1');
  });

  it('has no heading over nothing', () => {
    draw('first');
    expect(box.textContent).toBe('');
  });
});
