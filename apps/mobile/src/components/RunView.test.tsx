// @vitest-environment jsdom
import { ApiError, ERROR_TYPE_PREFIX, type Schedule, type ScheduleItem } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import type { LayoutKind } from '../layout/classify.ts';
import { RunView } from './RunView.tsx';
import { ScreenScroll, type ScreenScrollView } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';

const state = vi.hoisted(() => ({
  fontScale: 2,
  api: { event: vi.fn(), schedule: vi.fn(), pressScheduleItem: vi.fn() },
}));

vi.mock('react-native', async () => ({
  ...(await vi.importActual('react-native-web')),
  useWindowDimensions: () => ({ width: 1180, height: 820, fontScale: state.fontScale, scale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: 1180, height: 820 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));
vi.mock('../api.ts', () => ({ api: state.api }));
vi.mock('../followTopic.ts', () => ({ followReadingAgain: () => () => undefined }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));
vi.mock('../kit/serverNow.ts', () => ({
  useServerNow: () => new Date('2025-06-01T19:20:00Z'),
}));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('./Buttons.tsx', () => {
  const Button = (props: { accessibilityLabel: string; onPress: () => void; testID: string }) => (
    <button data-testid={props.testID} onClick={props.onPress}>
      {props.accessibilityLabel}
    </button>
  );

  return { PrimaryButton: Button, SecondaryButton: Button };
});
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./PushedTop.tsx', () => ({
  PushedTitle: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./Screen.tsx', async () => ({
  ScreenScroll: (await import('react')).createContext(null),
}));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));

const item = (over: Partial<ScheduleItem> & Pick<ScheduleItem, 'id' | 'title'>): ScheduleItem => ({
  startsAt: '2025-06-01T18:00:00+00:00',
  startedAt: null,
  endedAt: null,
  skipped: false,
  day: '2025-06-01',
  lengthMinutes: 30,
  place: 'Hall',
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

const ITEMS = [
  item({
    id: 'photos',
    title: 'Photographs',
    startsAt: '2025-06-01T17:30:00+00:00',
    place: 'Terrace',
    startedAt: '2025-06-01T17:30:00+00:00',
    endedAt: '2025-06-01T18:15:00+00:00',
    lengthMinutes: 45,
    ownerName: 'Sade Lawal',
  }),
  item({ id: 'toast', title: 'Toast', skipped: true, lengthMinutes: null }),
  item({
    id: 'dinner',
    title: 'Dinner',
    startsAt: '2025-06-01T18:40:00+00:00',
    startedAt: '2025-06-01T18:58:00+00:00',
    lengthMinutes: 75,
  }),
  item({ id: 'speeches', title: 'Speeches', startsAt: '2025-06-01T19:55:00+00:00' }),
  item({
    id: 'dance',
    title: 'First dance',
    startsAt: '2025-06-01T21:10:00+00:00',
    ownerName: 'Ada Nnaji',
  }),
];

const schedule = (items: ScheduleItem[] = ITEMS): Schedule => ({
  timeZone: 'UTC',
  earliest: '2025-06-01T06:00:00+00:00',
  latest: '2025-06-02T02:00:00+00:00',
  itemsMaximum: 200,
  staffingErased: false,
  items,
});

const changed = (id: string, over: Partial<ScheduleItem>) =>
  schedule(ITEMS.map((one) => (one.id === id ? { ...one, ...over } : one)));

const scrollTo = vi.fn();
const scroll = {
  ref: { current: { getInnerViewRef: () => host, scrollTo } },
  jumps: { current: true },
} as unknown as ScreenScrollView;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  state.fontScale = 2;
  state.api.event.mockResolvedValue({ id: 'e1', permissions: ['run_of_show.manage'] });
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

const titleRef = { current: null };
const onEvent = vi.fn();

async function show(kind: LayoutKind = 'tabletLandscape'): Promise<void> {
  const i18n = createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <ScreenScroll.Provider value={scroll}>
          <RunView
            eventId="e1"
            kind={kind}
            title="Run of show"
            titleRef={titleRef}
            onEvent={onEvent}
          />
        </ScreenScroll.Provider>
      </I18nextProvider>,
    ),
  );
}

const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = async (id: string) => act(async () => at(id)!.click());
const HALL = 'run.track.2025-06-01|Hall';
const TERRACE = 'run.track.2025-06-01|Terrace';

describe('the run view on a tablet at the large text sizes (sc-210940)', () => {
  it.each(['tabletLandscape', 'tabletPortrait'] as const)(
    'stacks one track at a time in place of the table, %s',
    async (kind) => {
      await show(kind);

      expect(host.textContent).not.toContain('Lasts');
      expect(at('run.over')!.textContent).toContain(
        'PhotographsDoneStarted 17:30 · planned 17:30 · 45 minSade Lawal',
      );

      await press(HALL);
      for (const word of ['NOW', 'NEXT', 'LATER', 'DONE AND SKIPPED'])
        expect(host.textContent).toContain(word);
      expect(at('run.over')!.textContent).toContain(
        'ToastSkippedPlanned 18:00 · No length setNo owner yet',
      );
    },
  );

  it('keeps the table at the ordinary sizes', async () => {
    state.fontScale = 1.353;
    await show();

    expect(host.textContent).toContain('Lasts');
    expect(at(HALL)).toBeNull();
    expect(at('run.over')).toBeNull();
  });

  it('leaves the phone as it was at the same text size', async () => {
    await show('phone');
    await press(HALL);

    expect(at('run.over')).toBeNull();
    expect(at('run.start.speeches')).not.toBeNull();
    expect(at('run.start.dance')).toBeNull();
  });

  it('offers Start on every item still to come, with its owner', async () => {
    await show();
    await press(HALL);

    expect(at('run.start.speeches')).not.toBeNull();
    expect(at('run.start.dance')!.parentElement!.textContent).toContain('Ada Nnaji');
    expect(at('run.finish.dinner')).not.toBeNull();
  });

  it('shows a reader the same items without Start or Finish', async () => {
    state.api.event.mockResolvedValue({ id: 'e1', permissions: [] });
    await show();
    await press(HALL);

    expect(host.textContent).toContain('First dance');
    expect(host.querySelector('[data-testid^="run.start."], [data-testid^="run.finish."]')).toBe(
      null,
    );
  });

  it('says what Start did at the top of Now, brings it into view and moves the focus to it', async () => {
    state.api.pressScheduleItem.mockResolvedValue(
      changed('dance', { startedAt: '2025-06-01T19:20:00+00:00' }),
    );
    await show();
    await press(HALL);
    expect(scrollTo).not.toHaveBeenCalled();
    await press('run.start.dance');

    expect(at('run.answer')!.textContent).toBe('First dance started 19:20');
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ animated: false })),
    );
    expect(moveScreenReaderFocus).toHaveBeenCalledWith(at('run.answer'));
  });

  it('says what Finish did', async () => {
    state.api.pressScheduleItem.mockResolvedValue(
      changed('dinner', { endedAt: '2025-06-01T19:20:00+00:00' }),
    );
    await show();
    await press(HALL);
    await press('run.finish.dinner');

    expect(at('run.answer')!.textContent).toBe('Dinner finished 19:20');
  });

  it('says a refused Start in the same place, once', async () => {
    state.api.pressScheduleItem.mockRejectedValue(
      new ApiError({
        type: `${ERROR_TYPE_PREFIX}item_started`,
        title: 'From the API',
        status: 409,
      }),
    );
    await show();
    await press(HALL);
    await press('run.start.speeches');

    expect(at('run.answer')!.textContent).toBe('This item has already started.');
    expect(host.textContent.match(/already started/gu)).toHaveLength(1);
  });

  it('brings the pressed track back when its Start is refused after another was picked', async () => {
    let refuse: (why: Error) => void = () => undefined;
    state.api.pressScheduleItem.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    await show();
    await press(HALL);
    await press('run.start.dance');
    await press(TERRACE);
    expect(at('run.start.dance')).toBeNull();
    await act(async () => refuse(new Error('offline')));

    expect(at('run.answer')!.textContent).toContain('That did not save.');
    expect(at('run.start.dance')).not.toBeNull();
    expect(moveScreenReaderFocus).toHaveBeenCalledWith(at('run.answer'));
  });

  it('shows the role alone on an erased event, on a skipped item too', async () => {
    state.api.schedule.mockResolvedValue({
      ...schedule(
        ITEMS.map((one) => ({
          ...one,
          ownerName: null,
          ownerRole: one.id === 'photos' ? 'Photographer' : null,
        })),
      ),
      staffingErased: true,
    });
    await show();
    expect(at('run.over')!.textContent).toContain('Photographer');

    await press(HALL);
    expect(at('run.over')!.textContent).toContain('ToastSkipped');
    expect(host.textContent).not.toContain('No owner yet');
  });

  it('keeps the chosen track and the answer when the text size and the orientation change', async () => {
    state.api.pressScheduleItem.mockRejectedValue(new Error('offline'));
    await show();
    await press(HALL);
    await press('run.start.speeches');

    state.fontScale = 1;
    await show();
    expect(host.textContent).toContain('Lasts');
    expect(at('run.over')).toBeNull();

    state.fontScale = 2;
    await show('tabletPortrait');
    expect(at('run.finish.dinner')).not.toBeNull();
    expect(at('run.answer')!.textContent).toContain('That did not save.');
  });

  it('keeps the table’s refusal above it, and says nothing of a Start that worked', async () => {
    state.fontScale = 1;
    state.api.pressScheduleItem.mockRejectedValueOnce(new Error('offline'));
    await show();
    await press('run.start.dance');
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('That did not save.');

    state.api.pressScheduleItem.mockResolvedValue(
      changed('dance', { startedAt: '2025-06-01T19:20:00+00:00' }),
    );
    await press('run.start.dance');
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).not.toContain('First dance started');
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
