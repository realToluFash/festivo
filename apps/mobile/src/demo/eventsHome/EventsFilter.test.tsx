// @vitest-environment jsdom
import { type EventsFilters, NO_EVENTS_FILTERS } from '@soirely/domain';
import { type ReactNode, act, useState } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { speechIn } from '../todayHome/todayHomeSpeech.ts';
import { FilterMenu, FilterSheet } from './EventsFilter.tsx';
import type { Level } from './eventsHomeStates.ts';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean };
  onPress?: () => void;
  onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
  style?: unknown;
}
interface Pick {
  field: { date: string };
  take: (moment: { date: string }) => void;
}

const seen = vi.hoisted(() => ({
  pick: null as Pick | null,
  said: [] as string[],
  focused: vi.fn(),
  widest: 60,
  days: {} as Drawn,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, ...rest }: Drawn) => {
    if (rest.testID?.endsWith('filter.days') === true) seen.days = rest;

    return <div data-testid={rest.testID}>{children}</div>;
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 50 }));
vi.mock('../../components/MomentPick.tsx', () => ({
  PickerLayer: () => null,
  pick: (picking: Pick) => {
    seen.pick = picking;
  },
  rememberOpener: () => undefined,
}));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    useReadOut: (words: string | null) =>
      useEffect(() => {
        if (words != null) seen.said.push(words);
      }, [words]),
  };
});
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: seen.focused }));
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  AnchoredMenu: ({ at, children }: Drawn & { at: object | null }) => at != null && children,
  useAnchorFollowsTurn: () => undefined,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ jewelled: () => ({}) }));
vi.mock('../layerHooks.ts', () => ({ useArrival: () => ({ current: null }) }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: ({ children }: Drawn) => children,
  Hairline: () => null,
  Words: ({ children, testID }: Drawn) => <span data-testid={testID}>{children}</span>,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, testID, accessibilityState, onPress }: Drawn) => (
    <button data-testid={testID} aria-checked={accessibilityState?.checked} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock('../WholeLine.tsx', () => ({ Wording: ({ children }: Drawn) => <b>{children}</b> }));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ children }: Drawn) => children,
  Over: ({ head, children }: Drawn & { head: ReactNode }) => (
    <>
      {head}
      {children}
    </>
  ),
}));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({
  BarPill: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button data-testid="demo.eventsHome.filter.done" onClick={onPress}>
      {label}
    </button>
  ),
  SheetBar: ({
    title,
    back,
    onBack,
    end,
  }: {
    title: string;
    back: string | null;
    onBack: () => void;
    end: ReactNode;
  }) => (
    <>
      {back != null && (
        <button data-testid="demo.eventsHome.filter.back" onClick={onBack}>
          {back}
        </button>
      )}
      <h2>{title}</h2>
      {end}
    </>
  ),
}));
vi.mock('./EventsParts.tsx', () => ({
  RAISED: '',
  useWidest: () => ({ widest: seen.widest, measure: null }),
  TextAction: ({ label, onPress, testID }: { label: string } & Drawn) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));

const SPEECH = speechIn('en');
const HOSTS = ['Adaeze Okafor', 'Ireti Balogun'];
const NOW = new Date('2026-10-24T09:41:00+01:00');

const box = document.createElement('div');
let root: Root;
let held: EventsFilters;

function Held({
  starts,
  level,
  typed = null,
  menu = false,
}: {
  starts: EventsFilters;
  level: Level;
  typed?: { from: string; to: string } | null;
  menu?: boolean;
}) {
  const [filters, setFilters] = useState(starts);
  const onFilters = (next: EventsFilters) => {
    held = next;
    setFilters(next);
  };
  const props = { filters, level, typed, onFilters, hosts: HOSTS, now: NOW, speech: SPEECH };

  return menu ? (
    <FilterMenu
      {...props}
      at={{ x: 0, y: 0, width: 90, top: 0 }}
      opener={{ current: null }}
      onAt={() => undefined}
      onClose={() => undefined}
    />
  ) : (
    <FilterSheet {...props} onClose={() => undefined} />
  );
}

const drawn = (name: string) =>
  box.querySelector<HTMLElement>(`[data-testid="demo.eventsHome.filter.${name}"]`);
const press = (name: string) => act(() => drawn(name)?.click());
const chooses = (end: 'from' | 'to', date: string) => {
  press(end);
  act(() => seen.pick?.take({ date }));
};
const draw = (props: Parameters<typeof Held>[0]) => {
  held = props.starts;
  act(() => root.render(<Held {...props} />));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(seen, { pick: null, said: [] });
  seen.focused.mockClear();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Between dates (sc-204075)', () => {
  it('starts from the preset it is opened from, and applies at once', () => {
    draw({ starts: { ...NO_EVENTS_FILTERS, when: { kind: 'month' } }, level: 'when' });
    press('when.between');
    expect(held.when).toEqual({ kind: 'between', from: '2026-10-01', to: '2026-10-31' });
    expect(drawn('still')).toBeNull();
  });

  it('keeps the dates applied while To is before From, says so once, and applies the pair made right', () => {
    draw({
      starts: {
        ...NO_EVENTS_FILTERS,
        when: { kind: 'between', from: '2026-10-01', to: '2026-10-31' },
      },
      level: 'when',
    });
    chooses('from', '2026-11-15');
    expect(held.when).toEqual({ kind: 'between', from: '2026-10-01', to: '2026-10-31' });
    expect(drawn('still')?.textContent).toBe(
      'To must be on or after From.Still using Thu 1 Oct to Sat 31 Oct.',
    );
    expect(seen.said).toEqual([
      'To must be on or after From. Still using Thu 1 Oct to Sat 31 Oct.',
    ]);

    chooses('to', '2026-11-20');
    expect(held.when).toEqual({ kind: 'between', from: '2026-11-15', to: '2026-11-20' });
    expect(drawn('still')).toBeNull();
  });

  it('applies nothing from any time until it has both ends', () => {
    draw({ starts: NO_EVENTS_FILTERS, level: 'when' });
    press('when.between');
    expect(drawn('from')?.textContent).toContain('Not chosen');
    expect(drawn('still')?.textContent).toBe('No date filter applied.');
    chooses('from', '2026-11-01');
    expect(held.when).toEqual({ kind: 'any' });
    chooses('to', '2026-11-01');
    expect(held.when).toEqual({ kind: 'between', from: '2026-11-01', to: '2026-11-01' });
  });

  it('opens an empty end on today, still empty, so a calendar closed with no day chosen leaves it so', () => {
    draw({ starts: NO_EVENTS_FILTERS, level: 'when' });
    press('when.between');
    press('to');
    expect(seen.pick).toMatchObject({
      field: { date: '' },
      opensOn: { date: NOW.toISOString().slice(0, 10) },
    });
    chooses('to', '2026-11-20');
    press('to');
    expect(seen.pick?.field.date).toBe('2026-11-20');
  });

  it.each([
    [60, false],
    [120, true],
  ])('puts To under From where a date %d wide would break (%s)', (widest, under) => {
    seen.widest = widest;
    draw({
      starts: NO_EVENTS_FILTERS,
      level: 'when',
      typed: { from: '2026-11-15', to: '2026-11-20' },
    });
    act(() => seen.days.onLayout?.({ nativeEvent: { layout: { width: 240 } } }));
    expect([seen.days.style].flat()).toEqual([
      expect.objectContaining({ flexDirection: 'row' }),
      under && { flexDirection: 'column' },
    ]);
  });

  it('gives way to a preset', () => {
    draw({
      starts: NO_EVENTS_FILTERS,
      level: 'when',
      typed: { from: '2026-11-15', to: '2026-10-31' },
    });
    press('when.any');
    expect(drawn('dates')).toBeNull();
    expect(held).toEqual(NO_EVENTS_FILTERS);
  });
});

describe('the filter’s levels (sc-204075)', () => {
  it.each([false, true])('goes down and back, and the focus with it (menu: %s)', (menu) => {
    draw({ starts: NO_EVENTS_FILTERS, level: 'top', menu });
    expect(drawn('back')).toBeNull();
    press('hosts');
    act(() => vi.advanceTimersByTime(50));
    expect(seen.focused).toHaveBeenCalledTimes(1);
    press('host.1');
    expect(held.hosts).toEqual(['Ireti Balogun']);
    press('back');
    act(() => vi.advanceTimersByTime(50));
    expect(seen.focused).toHaveBeenCalledTimes(2);
    expect(drawn('hosts')?.textContent).toContain('Ireti Balogun');
    press('clear');
    expect(held).toEqual(NO_EVENTS_FILTERS);
    expect(drawn('clear')).toBeNull();
  });
});
