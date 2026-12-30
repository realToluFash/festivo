// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useContext } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Shell, ShellContext } from '../../components/settingsShell.ts';
import type { EventSidebar } from '../events/EventFrame.tsx';
import type { OfflineBandBox } from '../OfflineBandBox.tsx';
import type { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import type { PhoneFoot } from '../phoneFoot.tsx';
import { WriteFrame } from './WriteFrame.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';

const app = vi.hoisted(() => ({
  went: [] as string[],
  held: false,
  /** How far up its foot is given to the page to fade; null for none. */
  foot: undefined as number | null | undefined,
  back: () => undefined as void,
  swipe: (_stopped: { repeat: () => void }) => undefined as void,
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    onPress?: () => void;
    accessibilityLabel?: string;
  }

  return {
    Drawn: ({ children }: DrawnProps) => children,
    Pressed: ({ children, testID, onPress, accessibilityLabel }: DrawnProps) => (
      <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
        {children}
      </button>
    ),
  };
});

vi.mock('expo-router', () => ({
  router: { dismissTo: () => app.went.push('Events') },
  usePreventRemove: (held: boolean, onSwipe: typeof app.swipe) => {
    app.held = held;
    app.swipe = onSwipe;
  },
}));
vi.mock('react-native', () => ({
  Pressable: Pressed,
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/useSystemBack.ts', () => ({
  useSystemBack: (active: boolean, onBack: () => void) => {
    if (active) app.back = onBack;
  },
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 60, tabBarFoot: () => 0 }));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'tabletPortrait' }) }));
vi.mock('../phoneFoot.tsx', () => ({
  PhoneFoot: ({ tall, children }: ComponentProps<typeof PhoneFoot>) => {
    app.foot = tall;

    return children;
  },
  TabFade: () => <i data-testid="fade" />,
}));
vi.mock('../assistant/AssistantState.tsx', () => ({ AssistantProvider: Drawn }));
vi.mock('../assistant/assistantModel.ts', () => ({ startOf: () => ({}) }));
vi.mock('../events/EventFrame.tsx', () => ({
  EventBar: () => <i data-testid="tabs" />,
  EventSidebar: ({ behind }: ComponentProps<typeof EventSidebar>) => {
    const shell = useContext(ShellContext);

    return (
      <>
        <button data-testid="events" onClick={behind?.onPress} />
        <button data-testid="today" onClick={() => shell?.onTab('Today')} />
        <button data-testid="settings" onClick={() => shell?.toSettings()} />
        <button data-testid="account" onClick={() => shell?.openSection('account')} />
      </>
    );
  },
  MoreSheet: () => null,
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../OfflineBandBox.tsx', () => ({
  OfflineBandBox: ({ words, testID, onRetry }: ComponentProps<typeof OfflineBandBox>) => (
    <>
      {words}
      <button data-testid={`${testID}.retry`} onClick={onRetry} />
    </>
  ),
}));
vi.mock('../overviewStages/AreaStrip.tsx', () => ({
  AreaStrip: ({ onArea }: ComponentProps<typeof AreaStrip>) => (
    <>
      <button data-testid="guests" onClick={() => onArea('guests')} />
      <button data-testid="seating" onClick={() => onArea('seating')} />
    </>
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

let host: HTMLElement;
let root: Root;

const go = (where: string) => () => void app.went.push(where);
const SHELL = {
  layout: 'portrait',
  onTab: (tab: string) => go(tab)(),
  toSettings: go('Settings'),
  openSection: (section: string) => go(section)(),
} as unknown as Shell;
const draw = (part: Partial<ComponentProps<typeof WriteFrame>>, layout = SHELL.layout) =>
  act(() =>
    root.render(
      <ShellContext.Provider value={{ ...SHELL, layout }}>
        <SpeechProvider language="en">
          <WriteFrame
            area="messages"
            shown={{} as ComponentProps<typeof WriteFrame>['shown']}
            now={new Date(0)}
            backToList={null}
            onArea={(area) => go(area)()}
            onElse={(what) => go(`${what}, not here`)()}
            {...part}
          >
            {null}
          </WriteFrame>
        </SpeechProvider>
      </ShellContext.Provider>,
    ),
  );
const press = (testID: string) =>
  act(() => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(app, { went: [], held: false });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const WAYS = [
  ['demo.write.back', 'Events'],
  ['events', 'Events'],
  ['today', 'Today'],
  ['settings', 'Settings'],
  ['account', 'account'],
  ['guests', 'guests'],
  ['seating', 'seating, not here'],
] as const;

it.each(WAYS)('goes at once from %s with nothing to lose', (way, to) => {
  draw({});
  press(way);

  expect([app.went, app.held]).toEqual([[to], false]);
});

it.each(WAYS)('hands %s to the question first, which takes it later', (way, to) => {
  const asked: (() => void)[] = [];
  draw({ holds: true, ask: (one) => asked.push(one) });
  press(way);
  expect([app.went, asked.length]).toEqual([[], 1]);
  asked[0]?.();

  expect(app.went).toEqual([to]);
});

it('hands the way a drawn area of the event is opened to the question too', () => {
  const asked: (() => void)[] = [];
  draw({ holds: true, ask: (one) => asked.push(one), ways: { Seating: go('Seating') } });
  press('seating');
  expect(app.went).toEqual([]);
  asked[0]?.();

  expect(app.went).toEqual(['Seating']);
});

it('has the app’s band over the list and the message while offline, and no longer', () => {
  const band = () => host.textContent.includes('Offline · as of 09:36');
  draw({ offlineAsOf: '09:36', onRetry: go('Try again') });
  expect(band()).toBe(true);
  press('demo.guestList.offline.retry');
  expect(app.went).toEqual(['Try again']);
  draw({ offlineAsOf: null });

  expect(band()).toBe(false);
});

it.each([
  ['Events, asking first', { backToList: null }, 'Events'],
  ['Messages, from a page opened over it', { backToList: go('Messages') }, 'Messages'],
  ['the page that asked for the box', { backToList: null, leave: go('the guest') }, 'the guest'],
] as const)('goes by Android’s Back where the bar’s Back goes: %s (OV-44)', (_, part, to) => {
  const asked: (() => void)[] = [];
  draw({ ...part, holds: true, ask: (one) => asked.push(one) });
  act(app.back);
  for (const one of asked) one();
  press('demo.write.back');
  for (const one of asked.slice(1)) one();

  expect(app.went).toEqual([to, to]);
});

it('stops iOS’s swipe back for the same question, which lets it leave later', () => {
  const asked: (() => void)[] = [];
  draw({ holds: true, ask: (one) => asked.push(one) });
  act(() => app.swipe({ repeat: go('off the page') }));
  expect([app.held, app.went, asked.length]).toEqual([true, [], 1]);
  asked[0]?.();

  expect(app.went).toEqual(['off the page']);
});

it.each([
  ['phone', 112, true],
  ['portrait', null, false],
  ['landscape', null, false],
] as const)('fades the page’s foot under the tabs on a phone alone: %s', (layout, foot, fades) => {
  draw({}, layout);

  expect([app.foot, host.querySelector('[data-testid="fade"]') != null]).toEqual([foot, fades]);
});

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

it('names the way back as the page asks, and reads it so', () => {
  const said = 'Back, Automatic messages';
  draw({ backToList: go('the timeline'), backWords: { name: 'Back', said } }, 'phone');
  press('demo.write.back');

  expect([at('demo.write.back')?.textContent, at('demo.write.back')?.ariaLabel]).toEqual([
    'Back',
    said,
  ]);
  expect(app.went).toEqual(['the timeline']);
});

it.each([
  ['phone', 0, false],
  ['landscape', null, false],
] as const)('has no tabs and no fade where a page has a %s to itself', (layout, foot, tabs) => {
  draw({ alone: true }, layout);

  expect([app.foot, at('tabs') != null, at('fade') != null]).toEqual([foot, tabs, false]);
});

it.each([
  ['phone', 220, true],
  ['landscape', null, false],
] as const)('fades as far up as what stands over the tabs of a %s', (layout, foot, stands) => {
  draw({ over: { tall: 220, image: '', children: <i data-testid="over" /> } }, layout);

  expect([app.foot, at('over') != null]).toEqual([foot, stands]);
});
