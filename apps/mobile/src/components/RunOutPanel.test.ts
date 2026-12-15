// @vitest-environment jsdom
import type { Freshness, HowItsGoingRead, RunOutPanelRead } from '@soirely/domain';
import { createInstance } from 'i18next';
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import { RunOutPanel, useRunOutChoice } from './RunOutPanel.tsx';

const api = vi.hoisted(() => ({ runOutChoices: vi.fn(), markItemAvailable: vi.fn() }));
const t = await createInstance().init({ lng: 'en', resources: { en: { translation: en } } });

vi.mock('../api.ts', () => ({ api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('react-native', () => {
  const View = ({ testID, children }: { testID?: string; children?: ReactNode }) =>
    createElement('div', { 'data-testid': testID }, children);
  return {
    View,
    Animated: {
      View,
      Value: class {
        setValue() {}
      },
      multiply: () => 0,
    },
    Modal: ({ visible, children }: { visible: boolean; children?: ReactNode }) =>
      visible ? children : null,
    Pressable: ({ accessibilityLabel }: { accessibilityLabel?: string }) =>
      createElement('button', { 'aria-label': accessibilityLabel }),
    ScrollView: View,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('expo-crypto', () => ({}));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../motion.ts', () => ({}));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../updateRequired.ts', () => ({ useModalOpen: (open: boolean) => open }));
vi.mock('../openSheets.ts', () => ({ useOpenSheet: () => {} }));
vi.mock('./Buttons.tsx', () => ({
  SecondaryButton: ({ label, onPress }: { label: string; onPress: () => void }) =>
    createElement('button', { onClick: onPress }, label),
}));
vi.mock('./EscapeAsBack.tsx', () => ({ EscapeAsBack: () => null }));
vi.mock('./FloorScreen.tsx', () => ({ Strip: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Screen.tsx', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./Sheet.tsx', () => ({
  useWindowTurn: (open: boolean) => ({ shown: open, gone: vi.fn() }),
  useFocusBack: () => {},
}));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: { children?: ReactNode }) => children }));

it.each([true, false])(
  'opens the choice panel offline with a previous read: %s',
  async (cached) => {
    const eventId = 'event';
    const course = { id: 'main', name: 'Mains' };
    const item = { key: 'chicken', name: 'Chicken', waiting: 1 };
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
    api.runOutChoices.mockReset().mockResolvedValue(read);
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
      const offline: Freshness = { state: 'noConnection', asOf, waiting: 0 };
      const online: Freshness = { state: 'connected', asOf };
      await act(async () => {
        root.render(createElement(Harness, { freshness: cached ? online : offline }));
      });
      expect(choice?.panel.shown).toBeNull();

      act(() => root.render(createElement(Harness, { freshness: offline })));
      await act(async () => choice?.open(course.id, item, null));

      expect(choice?.panel.shown).toMatchObject({ waiting: 1, read: cached ? read : null });
      expect(onRefused).not.toHaveBeenCalled();
      expect(api.runOutChoices).toHaveBeenCalledTimes(cached ? 1 : 0);

      act(() => root.render(createElement(Harness, { freshness: online })));
      await act(async () => {
        await choice?.panel.reread();
      });
      expect(choice?.panel.shown?.read).toBe(read);
      expect(api.runOutChoices).toHaveBeenLastCalledWith(eventId, course.id, item.key);
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it('shows the alert count and refuses Mark available again in the unloaded offline panel', () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const onSaid = vi.fn();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    act(() =>
      root.render(
        createElement(RunOutPanel, {
          eventId: 'event',
          shown: {
            eventId: 'event',
            courseId: 'main',
            item: 'chicken',
            name: 'Chicken',
            waiting: 9,
            read: null,
            asOf: null,
          },
          freshness: { state: 'noConnection', asOf: new Date('2026-12-15T20:22:00Z'), waiting: 0 },
          opener: { current: null },
          stamp: null,
          reread: vi.fn(),
          onClose: vi.fn(),
          onAvailable: vi.fn(),
          onSaid,
          onChanged: vi.fn(),
        }),
      ),
    );

    const unloaded = container.querySelector('[data-testid="runOut.unloaded"]');
    expect(unloaded?.textContent).toContain('9 waiting for a choice');
    expect(unloaded?.textContent).toContain(
      'Who’s waiting and what they can have instead hasn’t loaded.',
    );
    const actions = [...container.querySelectorAll('button')].filter(
      (button) => button.textContent !== '',
    );
    expect(actions.map((button) => button.textContent)).toEqual(['Mark available again']);

    act(() => actions[0]?.click());
    const refusal =
      'Needs a connection to mark Chicken available again. Nothing is kept to send later.';
    expect(container.textContent).toContain(refusal);
    expect(onSaid).toHaveBeenCalledWith(refusal);
    expect(api.markItemAvailable).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
