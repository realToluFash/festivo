// @vitest-environment jsdom
import i18next from 'i18next';
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { BarsAndTabsScreen } from './BarsAndTabsScreen.tsx';
import type { BarsLanguage, BarsState } from './barsAndTabsRules.ts';

const TAB = 120;
const ROW = 400;

vi.mock('react-native', async () => {
  const { useEffect, useImperativeHandle } = await import('react');
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    onLayout?: (event: { nativeEvent: { layout: { x: number; width: number } } }) => void;
  }
  const Drawn = ({ children, testID, accessibilityLabel, onLayout }: DrawnProps) => {
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { x: 0, width: TAB } } });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div data-testid={testID} aria-label={accessibilityLabel}>
        {children}
      </div>
    );
  };

  return {
    Pressable: Drawn,
    ScrollView: ({
      ref,
      children,
      onLayout,
      onContentSizeChange,
      onScroll,
    }: DrawnProps & {
      ref?: React.Ref<unknown>;
      onContentSizeChange?: (width: number) => void;
      onScroll?: (event: { nativeEvent: { contentOffset: { x: number } } }) => void;
    }) => {
      useImperativeHandle(ref, () => ({
        scrollTo: ({ x }: { x: number }) => onScroll?.({ nativeEvent: { contentOffset: { x } } }),
      }));
      useEffect(() => {
        onLayout?.({ nativeEvent: { layout: { x: 0, width: ROW } } });
        onContentSizeChange?.(10 * TAB);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      return children;
    },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    View: Drawn,
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/SettingsParts.tsx', () => ({ Pill: () => null }));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, TABS: [] }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../steps/Lines.tsx', () => ({ DemoOnly: () => null }));
vi.mock('../DemoScreen.tsx', () => ({ NavBar: () => null, goBack: () => undefined }));
vi.mock('../focusedHeader/FocusedHeaderScreen.tsx', () => ({ Choices: () => null }));
vi.mock('../pagePattern/PagePatternParts.tsx', () => ({
  BackPill: () => null,
  BarButton: () => null,
}));

let host: HTMLElement;
let root: Root;

const cue = (side: 'start' | 'end') =>
  host.querySelector(`[data-testid="demo.bars.cue.${side}"]`)?.getAttribute('aria-label') ?? null;
const open = (state: BarsState, language: BarsLanguage) =>
  act(() => root.render(<BarsAndTabsScreen start={{ state, language }} />));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // eslint-disable-next-line import/no-named-as-default-member
  await i18next.use(initReactI18next).init({ lng: 'en', resources: {} });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it.each([
  ['en', 'Show more tabs', 'Show earlier tabs'],
  ['fr', 'Afficher les onglets suivants', 'Afficher les onglets précédents'],
] as const)(
  'names the chevron drawn at each end of the row in its language: %s (sc-190505)',
  (language, more, earlier) => {
    open('start', language);
    expect([cue('start'), cue('end')]).toEqual([null, more]);

    act(() => root.unmount());
    root = createRoot(host);
    open('end', language);
    expect([cue('start'), cue('end')]).toEqual([earlier, null]);
  },
);
