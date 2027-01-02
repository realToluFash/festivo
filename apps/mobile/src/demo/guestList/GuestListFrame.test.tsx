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
  onPress?: () => void;
}

const frame = vi.hoisted(() => ({
  in: null as string | null,
  went: [] as string[],
  back: null as (() => void) | null,
}));
const { Drawn } = vi.hoisted(() => ({
  Drawn: ({ children, accessibilityLabel, testID, onPress }: DrawnProps) => (
    <div data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </div>
  ),
}));

vi.mock('expo-router', () => ({
  useRoute: () => ({ key: 'page' }),
  router: { dismissTo: (href: string) => void frame.went.push(href) },
}));
vi.mock('react-native', () => ({
  Pressable: Drawn,
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../overviewStages/RootBack.tsx', () => ({
  RootBack: ({ active, onBack }: { active: boolean; onBack: () => void }) => {
    frame.back = active ? onBack : null;

    return null;
  },
}));
vi.mock('../overviewStages/useStageBell.tsx', () => ({
  useStageBell: () => ({
    onBell: () => undefined,
    bellRef: { current: null },
    place: null,
    covered: null,
  }),
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 60, tabBarFoot: () => 0 }));
vi.mock('../OfflineBandBox.tsx', () => ({ OfflineBandBox: () => null }));
vi.mock('../phoneFoot.tsx', () => ({ PhoneFoot: Drawn, TabFade: () => null }));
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

function draw(
  layout: FrameProps['layout'],
  language: Language,
  backToList: FrameProps['backToList'] = null,
  covered = false,
  closes: FrameProps['closes'] = null,
) {
  frame.back = null;
  act(() =>
    root.render(
      <ListSpeech language={language}>
        <GuestListFrame
          {...{ layout, onRetry: () => undefined, onElse: () => undefined }}
          shown={shownSample(longListAt('planning', 'manager').told)}
          now={new Date('2026-08-31T09:41:00Z')}
          offlineAsOf={null}
          backToList={backToList}
          covered={covered}
          closes={closes}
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
    expect(sidebar?.getAttribute('aria-label')).toBe(`${language}.backTo:events`);
    expect(labelOf('demo.guestList.bell')).toBe(BELL[language]);

    draw('portrait', language);
    expect(host.querySelector('[data-testid="strip"]')?.textContent).toBe(`${language}.guests`);
    expect(labelOf('demo.guestList.back')).toBe(`${language}.backTo:events`);
  },
);

it.each([
  ['Events', null, ['/demo/overview-stages-events']],
  ['the list, from a guest’s page over it', () => void frame.went.push('the list'), ['the list']],
] as const)('goes by Android’s Back where the bar’s Back goes: %s (OV-44)', (_, over, to) => {
  frame.went = [];
  draw('phone', 'en', over);
  act(() => frame.back?.());
  expect(frame.went).toEqual(to);
  act(() => host.querySelector<HTMLElement>('[data-testid="demo.guestList.back"]')?.click());

  expect(frame.went).toEqual([...to, ...to]);
});

it('leaves Android’s Back to what stands over the whole list (OV-44)', () => {
  draw('phone', 'en', null, true);
  expect(frame.back).toBeNull();
  draw('phone', 'en');

  expect(frame.back).not.toBeNull();
});

it('closes the guest beside the list before it leaves the event (sc-190507)', () => {
  const close = vi.fn();
  frame.went = [];
  draw('landscape', 'en', null, false, close);
  act(() => frame.back?.());

  expect(close).toHaveBeenCalledOnce();
  expect(frame.went).toEqual([]);
});
