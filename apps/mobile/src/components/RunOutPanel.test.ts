// @vitest-environment jsdom
import type { Freshness, HowItsGoingRead, RunOutPanelRead } from '@soirely/domain';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { useRunOutChoice } from './RunOutPanel.tsx';

const api = vi.hoisted(() => ({ runOutChoices: vi.fn() }));

vi.mock('../api.ts', () => ({ api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native', () => ({ StyleSheet: { create: (styles: unknown) => styles } }));
vi.mock('react-native-safe-area-context', () => ({}));
vi.mock('expo-crypto', () => ({}));
vi.mock('../layout/useLayout.ts', () => ({}));
vi.mock('../motion.ts', () => ({}));
vi.mock('../reducedMotion.ts', () => ({}));
vi.mock('../updateRequired.ts', () => ({}));
vi.mock('../openSheets.ts', () => ({}));
vi.mock('./Buttons.tsx', () => ({}));
vi.mock('./EscapeAsBack.tsx', () => ({}));
vi.mock('./FloorScreen.tsx', () => ({}));
vi.mock('./Glyph.tsx', () => ({}));
vi.mock('./Screen.tsx', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./Sheet.tsx', () => ({}));
vi.mock('./Text.tsx', () => ({}));

it('opens the choice panel from a cached alert after losing connection', async () => {
  const eventId = 'event';
  const course = { id: 'main', name: 'Mains' };
  const item = { key: 'chicken', name: 'Chicken' };
  const station = { id: 'grill', name: 'Grill' };
  const since = '2026-12-15T20:22:00Z';
  const asOf = new Date(since);
  const source: HowItsGoingRead = {
    phase: 'on',
    course,
    counts: null,
    sections: [],
    kitchen: [],
    alerts: [{ kind: 'runOut', id: 'alert', item, course, station, waiting: 1, since }],
    earlier: [],
    tables: [],
  };
  const read: RunOutPanelRead = {
    item: { ...item, course, station },
    runOut: { at: since, by: null },
    standing: null,
    choices: [{ key: 'beef', name: 'Beef', covers: 1 }],
    without: { covers: 1 },
    ask: { covers: 1 },
    asking: null,
    waiting: [],
    changed: [],
  };
  api.runOutChoices.mockResolvedValueOnce(read).mockRejectedValue(new Error('offline'));
  const onRefused = vi.fn();
  const onSaid = vi.fn();
  const onChanged = vi.fn();
  let choice: ReturnType<typeof useRunOutChoice> | undefined;

  function Harness({ freshness }: { freshness: Freshness }) {
    choice = useRunOutChoice({ eventId, freshness, source, onRefused, onSaid, onChanged });
    return null;
  }

  const root = createRoot(document.createElement('div'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => {
      root.render(createElement(Harness, { freshness: { state: 'connected', asOf } }));
    });
    expect(api.runOutChoices).toHaveBeenCalledExactlyOnceWith(eventId, course.id, item.key);
    expect(choice?.panel.shown).toBeNull();

    act(() => {
      root.render(
        createElement(Harness, { freshness: { state: 'noConnection', asOf, waiting: 0 } }),
      );
    });
    await act(async () => choice?.open(course.id, item, null));

    expect(choice?.panel.shown?.read).toBe(read);
    expect(onRefused).not.toHaveBeenCalled();
    expect(api.runOutChoices).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
