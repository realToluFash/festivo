// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { NO_VISIT, keepVisit } from '../overviewStages/overviewStagesVisit.ts';
import { TellNewDatesScreen } from './TellNewDates.tsx';
import type { TellState } from './tellStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const device = vi.hoisted(() => ({ keys: 0, top: 0 }));

vi.mock('expo-linking', () => ({ addEventListener: () => ({ remove: () => undefined }) }));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: device.top, bottom: 34 }),
}));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => device.keys > 0 }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/Sheet.tsx', () => ({
  SHEET_GRABBER_STRIP: 20,
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => open && children,
}));
vi.mock('../addingGuests/AddingGuestsParts.tsx', () => ({
  WideButton: ({ label, testID }: { label: string; testID: string }) => (
    <button data-testid={testID}>{label}</button>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  FieldBox: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../overviewStages/StageScreen.tsx', () => ({
  OverviewStagesScreen: ({ over }: { over: ReactNode }) => over,
}));
vi.mock('../writeToGuests/WriteLayer.tsx', async () => ({
  LayerBody: (await drawn()).Drawn,
  useKeysAtFoot: () => device.keys,
  useWholeWindow: () => shell.window,
}));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ MessageMark: () => null }));

const KEYS: Record<Layout, number> = { phone: 336, portrait: 420, landscape: 420 };
const TOP: Record<Layout, number> = { phone: 62, portrait: 24, landscape: 24 };
const WINDOW = { ...shell.window };
const SIZES: Record<Layout, { width: number; height: number }> = {
  phone: { width: 402, height: 874 },
  portrait: { width: 834, height: 1194 },
  landscape: { width: 1194, height: 834 },
};
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  keepVisit(NO_VISIT);
  Object.assign(shell, { layout: 'phone', stacked: false, window: WINDOW });
  device.keys = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const part = (id: string) =>
  host.querySelector<HTMLElement>(`[data-testid="demo.tellNewDates.${id}"]`);
const words = (id: string) => part(id)?.textContent ?? '';

function draw(state: TellState, layout: Layout = 'phone') {
  Object.assign(shell, { layout, window: SIZES[layout] });
  device.top = TOP[layout];
  act(() => root.render(<TellNewDatesScreen state={state} language="en" />));
  act(() => vi.advanceTimersByTime(1000));
}

describe('who is told, by Send', () => {
  const both = (state: TellState, layout: Layout) => {
    draw(state, layout);
    expect(part('body')?.contains(part('send'))).toBe(true);

    return words('toWhom');
  };

  it.each(['phone', 'landscape'] as const)('stays there with the keys up on a %s', (layout) => {
    device.keys = KEYS[layout];

    expect(both('tellAskedLonger', layout)).toMatch(/^Adaeze & Tunde’s wedding.*130 guests$/);
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'stays there at stacked text on a %s',
    (layout) => {
      shell.stacked = true;

      expect(both('tellAskedOther', layout)).toMatch(/^Zainab & Kola’s wedding.*84 guests$/);
    },
  );

  it('is in the heading alone where that never scrolls', () => {
    draw('tellAsked');

    expect(part('toWhom')).toBeNull();
    expect(part('body')?.contains(part('event'))).toBe(false);
    expect(words('event')).toContain('Adaeze & Tunde’s wedding');
    expect(host.textContent).toContain('Tell 130 guests?');
  });
});

describe('what is sent', () => {
  it('asks the question under the dates', () => {
    draw('tellAsked');

    expect(words('message')).toMatch(/^The dates are now .*Can you still come\?$/);
    expect(host.textContent).toContain('In texts it reads “Still coming?”.');
    expect(part('longer')).toBeNull();
  });

  it('explains the extra credits under the total', () => {
    draw('tellAskedLonger');

    expect(words('credits')).toContain('use 65 credits');
    expect(words('longer')).toBe(
      'The date question makes 22 texts use more parts. The total includes 22 extra credits for this.',
    );
  });

  it('says nothing of texts where none is sent', () => {
    draw('tellAskedNoTexts');

    expect(host.textContent).toContain('Only guests who said yes to different dates');
    expect(host.textContent).not.toContain('In texts it reads');
    expect(host.textContent).not.toContain('SMS');
  });
});
