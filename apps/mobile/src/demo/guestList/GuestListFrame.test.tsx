// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import type { AssistantProvider } from '../assistant/AssistantState.tsx';
import type { EventSidebar } from '../events/EventFrame.tsx';
import type { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { shownSample } from '../overviewStages/overviewStagesSample.ts';
import { type FrameProps, GuestListFrame } from './GuestListFrame.tsx';
import { ListSpeech } from './GuestListSpeech.tsx';
import { longListAt } from './longList.ts';

interface DrawnProps {
  children?: ReactNode;
  accessibilityLabel?: string;
  testID?: string;
}

const frame = vi.hoisted(() => ({ in: null as string | null }));
const { Drawn } = vi.hoisted(() => ({
  Drawn: ({ children, accessibilityLabel, testID }: DrawnProps) => (
    <div data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
}));

vi.mock('expo-router', () => ({ router: { dismissTo: () => undefined } }));
vi.mock('react-native', () => ({
  Pressable: Drawn,
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 60, tabBarFoot: () => 0 }));
vi.mock('../OfflineBandBox.tsx', () => ({ OfflineBandBox: () => null }));
vi.mock('../assistant/AssistantState.tsx', () => ({
  AssistantProvider: ({ start, children }: ComponentProps<typeof AssistantProvider>) => {
    frame.in = start.titleIn;

    return children;
  },
}));
vi.mock('../events/EventFrame.tsx', () => ({
  EventBar: () => null,
  EventSidebar: ({ behind }: ComponentProps<typeof EventSidebar>) => (
    <nav aria-label={behind?.heard}>{behind?.name}</nav>
  ),
  MoreSheet: () => null,
  useFrameWord: () => (key: string) => `${frame.in}.${key}`,
}));
vi.mock('../overviewStages/AreaStrip.tsx', () => ({
  AreaStrip: ({ word }: ComponentProps<typeof AreaStrip>) => (
    <div data-testid="strip">{word?.('guests')}</div>
  ),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  BarWords: Drawn,
  Dots: () => null,
  Mark: () => null,
}));
vi.mock('../overviewStages/useAssistantWord.ts', () => ({
  useAssistantWord: () => ({ worded: true, widthOf: () => undefined }),
}));
vi.mock('../settings/Frame.tsx', () => ({
  Landscape: ({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) => (
    <>
      {sidebar}
      {children}
    </>
  ),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const BELL: Record<Language, string> = {
  en: 'Notifications',
  es: 'Notificaciones',
  fr: 'Notifications',
  pt: 'Notificações',
};

function draw(layout: FrameProps['layout'], language: Language) {
  act(() =>
    root.render(
      <ListSpeech language={language}>
        <GuestListFrame
          {...{ layout, onRetry: () => undefined, onElse: () => undefined }}
          shown={shownSample(longListAt('planning', 'manager').told)}
          now={new Date('2026-08-31T09:41:00Z')}
          offlineAsOf={null}
          backToList={null}
          onAdd={null}
          addSunk={false}
        >
          {null}
        </GuestListFrame>
      </ListSpeech>,
    ),
  );
}
const labelOf = (testID: string) =>
  host.querySelector(`[data-testid="${testID}"]`)?.getAttribute('aria-label');

it.each(LANGUAGES)(
  'has the event round the list in the list’s own language (AG-07): %s',
  (language) => {
    draw('landscape', language);
    const sidebar = host.querySelector('nav');

    expect(frame.in).toBe(language);
    expect(sidebar?.textContent).toBe(`${language}.events`);
    expect(sidebar?.getAttribute('aria-label')).toBe(`${language}.backToEvents`);
    expect(labelOf('demo.guestList.bell')).toBe(BELL[language]);

    draw('portrait', language);
    expect(host.querySelector('[data-testid="strip"]')?.textContent).toBe(`${language}.guests`);
    expect(labelOf('demo.guestList.back')).toBe(`${language}.backToEvents`);
  },
);
