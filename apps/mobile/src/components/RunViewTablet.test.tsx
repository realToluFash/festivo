// @vitest-environment jsdom
import type { Schedule, ScheduleItem } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import type { LayoutKind } from '../layout/classify.ts';
import { RunView } from './RunView.tsx';

const state = vi.hoisted(() => ({
  width: 1024,
  height: 768,
  api: { event: vi.fn(), schedule: vi.fn(), pressScheduleItem: vi.fn() },
}));

vi.mock('react-native', async () => ({
  ...(await vi.importActual('react-native-web')),
  useWindowDimensions: () => ({ width: state.width, height: state.height, fontScale: 1, scale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: state.width, height: state.height }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));
vi.mock('../api.ts', () => ({ api: state.api }));
vi.mock('../followTopic.ts', () => ({ followReadingAgain: () => () => undefined }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB', currentLocale: () => 'en' }));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('./Field.tsx', () => ({ CONTROL_TEXT_SIZE: 17 }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./PushedTop.tsx', () => ({
  PushedTitle: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./Screen.tsx', async () => ({
  ScreenScroll: (await import('react')).createContext(null),
}));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));

const item = (over: Partial<ScheduleItem>): ScheduleItem => ({
  id: 'i',
  title: 'Item',
  startsAt: '2025-06-01T18:00:00+00:00',
  startedAt: null,
  endedAt: null,
  skipped: false,
  day: '2025-06-01',
  lengthMinutes: 30,
  place: null,
  ownerName: null,
  ownerRole: null,
  note: null,
  fixedTime: false,
  showToGuests: false,
  course: null,
  courseNotice: false,
  version: 1,
  ...over,
});

const schedule = (over: Partial<Schedule> = {}): Schedule => ({
  timeZone: 'UTC',
  earliest: '2025-06-01T06:00:00+00:00',
  latest: '2025-06-02T02:00:00+00:00',
  itemsMaximum: 200,
  staffingErased: false,
  items: [
    item({
      id: 'speeches',
      title: 'Speeches',
      startedAt: '2025-06-01T18:05:00+00:00',
      ownerName: 'Ngozi',
      ownerRole: 'MC',
    }),
    item({
      id: 'portraits',
      title: 'Portraits',
      startsAt: '2025-06-01T20:00:00+00:00',
      ownerRole: 'Photographer',
    }),
  ],
  ...over,
});

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  state.api.schedule.mockResolvedValue(schedule());
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function show(kind: LayoutKind, width: number, permissions = ['run_of_show.manage']) {
  Object.assign(state, { width, height: kind === 'tabletPortrait' ? 1194 : 744 });
  state.api.event.mockResolvedValue({ id: 'e1', permissions });
  const i18n = createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <RunView
          eventId="e1"
          kind={kind}
          title="Run of show"
          titleRef={{ current: null }}
          onEvent={vi.fn()}
        />
      </I18nextProvider>,
    ),
  );
}

const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const texts = () =>
  [...host.querySelectorAll<HTMLElement>('*')].filter((one) => one.children.length === 0);
const saying = (words: string) => texts().find((one) => one.textContent === words);
/** The cell of the row that a text stands in: the item's cell holds its title too. */
const cellOf = (words: string) => saying(words)?.parentElement?.textContent ?? '';

describe('the tablet run view’s columns (sc-210939)', () => {
  it.each([
    ['tabletPortrait', 834],
    ['tabletPortrait', 1032],
    ['tabletLandscape', 1024],
    ['tabletLandscape', 1132],
  ] as const)('puts the owner under the item beside buttons: %s at %i', async (kind, width) => {
    await show(kind, width);

    expect(saying('Item')).toBeDefined();
    expect(saying('Owner')).toBeUndefined();
    expect(cellOf('Ngozi')).toMatch(/^Speeches.*Ngozi$/u);
    expect(cellOf('No owner yet')).toMatch(/^Portraits.*No owner yet$/u);
  });

  it('keeps the owner in its own column from an iPad mini on its side', async () => {
    await show('tabletLandscape', 1133);

    expect(saying('Owner')).toBeDefined();
    expect(cellOf('Ngozi')).toMatch(/^18:00/u);
    expect(at('run.finish.speeches')).not.toBeNull();
  });

  it.each([
    ['tabletPortrait', 834],
    ['tabletLandscape', 1024],
  ] as const)('keeps a reader’s owner column, with no buttons: %s', async (kind, width) => {
    await show(kind, width, []);

    expect(saying('Owner')).toBeDefined();
    expect(getComputedStyle(saying('Ngozi')!).width).toBe('150px');
    expect(host.querySelector('[data-testid^="run.start."], [data-testid^="run.finish."]')).toBe(
      null,
    );
  });

  it('puts the role alone under the item once names are erased, and nothing where there is none', async () => {
    const { items } = schedule();
    state.api.schedule.mockResolvedValue(
      schedule({
        staffingErased: true,
        items: [{ ...items[0]!, ownerName: null, ownerRole: null }, items[1]!],
      }),
    );
    await show('tabletPortrait', 834);

    expect(saying('Role')).toBeUndefined();
    expect(cellOf('Photographer')).toMatch(/^Portraits.*Photographer$/u);
    expect(host.textContent).not.toContain('No owner');
  });

  it('gives a started row’s time a 160 pt column, so the longest start line stays whole', async () => {
    await show('tabletPortrait', 834);

    expect(getComputedStyle(saying('started 18:05')!.parentElement!).width).toBe('160px');
  });

  it('gives Start and Finish one 148 pt column, both at its right edge', async () => {
    await show('tabletPortrait', 834);

    for (const id of ['run.finish.speeches', 'run.start.portraits']) {
      const column = getComputedStyle(at(id)!.parentElement!.parentElement!);
      expect(column.width, id).toBe('148px');
      expect(column.alignItems, id).toBe('flex-end');
    }
  });
});
