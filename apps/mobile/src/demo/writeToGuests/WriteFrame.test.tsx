// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useContext } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Shell, ShellContext } from '../../components/settingsShell.ts';
import type { EventSidebar } from '../events/EventFrame.tsx';
import type { OfflineBandBox } from '../OfflineBandBox.tsx';
import type { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import type { PhoneFoot } from '../phoneFoot.tsx';
import { useBandPlace } from '../BandPlace.tsx';
import { WriteFrame } from './WriteFrame.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';

interface DrawnChildren {
  children?: ReactNode;
}

const app = vi.hoisted(() => ({
  went: [] as string[],
  held: false,
  /** How far up its foot is given to the page to fade; null for none. */
  foot: undefined as number | null | undefined,
  /** How tall the page under its bar is. */
  room: 0,
  /** How many the band takes at its smaller size. */
  rows: 2,
  /** How much taller its words are once a try has failed. */
  longer: 0,
  said: [] as (string | null)[],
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
  useRoute: () => ({ key: 'page' }),
  router: { dismissTo: () => app.went.push('Events') },
  usePreventRemove: (held: boolean, onSwipe: typeof app.swipe) => {
    app.held = held;
    app.swipe = onSwipe;
  },
}));
vi.mock('react-native', async () => {
  const { useLayoutEffect } = await import('react');
  type Told = (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;

  return {
    Keyboard: { isVisible: () => false },
    Platform: { OS: 'ios' },
    Pressable: Pressed,
    StyleSheet: { create: (styles: unknown) => styles },
    TextInput: { State: { currentlyFocusedInput: () => null } },
    View: ({ onLayout, children }: DrawnChildren & { onLayout?: Told }) => {
      const { room } = app;
      useLayoutEffect(() => {
        if (room > 0) onLayout?.({ nativeEvent: { layout: { width: 800, height: room } } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [room]);

      return children;
    },
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../overviewStages/RootBack.tsx', () => ({
  RootBack: ({ onBack }: { onBack: () => void }) => {
    app.back = onBack;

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
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string | null) => app.said.push(words),
}));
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
vi.mock('../assistant/AssistantFrame.tsx', () => ({
  AssistantPanel: () => null,
  AssistantSheet: () => null,
}));
vi.mock('../assistant/AssistantState.tsx', () => ({
  AssistantProvider: Drawn,
  useAssistant: () => null,
  useAssistantOpener: () => null,
}));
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
vi.mock('../OfflineBandBox.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    OfflineBandBox: (band: ComponentProps<typeof OfflineBandBox>) => {
      const { words, later, most, busy, held, retryRef, onFitted, onRetry, testID } = band;
      useEffect(() => {
        const more = words.startsWith('Still') ? app.longer : 0;
        onFitted?.((most == null ? 160 : 95) + more, most == null ? 3 : app.rows);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [most, words]);

      return (
        <section data-testid={testID} data-most={most} data-busy={busy} data-later={later}>
          {words}
          <button
            ref={retryRef as ComponentProps<'button'>['ref']}
            data-testid={`${testID}.retry`}
            onClick={onRetry}
            onFocus={held?.onFocus as (() => void) | undefined}
            onBlur={held?.onBlur as (() => void) | undefined}
          />
        </section>
      );
    },
  };
});
vi.mock('../../components/Measured.tsx', () => ({
  Measured: ({ children }: DrawnChildren) => <div data-testid="measured">{children}</div>,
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
  useStacked: () => false,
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
const draw = (
  { children = null, ...part }: Partial<ComponentProps<typeof WriteFrame>>,
  layout = SHELL.layout,
) =>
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
            {children}
          </WriteFrame>
        </SpeechProvider>
      </ShellContext.Provider>,
    ),
  );
const press = (testID: string) =>
  act(() => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(app, { went: [], held: false, room: 0, rows: 2, longer: 0, said: [] });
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

it('closes what stands over a message before the message, and that before the event (sc-190507)', () => {
  const message = { backToList: go('Messages'), closes: go('Messages') };
  draw({ ...message, closesFirst: go('the sheet') }, 'phone');
  act(app.back);
  draw(message, 'phone');
  act(app.back);
  draw({}, 'phone');
  act(app.back);

  expect(app.went).toEqual(['the sheet', 'Messages', 'Events']);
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

describe('the band over a box that is typed in (WG-13)', () => {
  const TITLE = 65;
  const GAP = 6;
  function Box({ needs }: { needs: number }) {
    const { moving } = useBandPlace(needs, 'under', TITLE);

    return <p data-testid="moved">{moving != null && 'in the page'}</p>;
  }
  const band = () => {
    const one = host.querySelector<HTMLElement>('[data-testid="demo.guestList.offline"]');

    return one == null ? null : (one.dataset.most ?? 'whole');
  };
  const over = (left: number, part: Partial<ComponentProps<typeof WriteFrame>> = {}) => {
    app.room = 700;
    draw({ offlineAsOf: '09:36', children: <Box needs={700 - left} />, ...part });

    return [band(), host.querySelector('[data-testid="moved"]')?.textContent];
  };

  it('is as small as the box’s own words where the whole one leaves the title no room', () => {
    expect(over(160 + GAP + TITLE)).toEqual(['whole', '']);
    expect(over(160 + GAP + TITLE - 1)).toEqual(['2', '']);
    expect(over(95 + GAP)).toEqual(['2', '']);
    expect(over(95 + GAP - 1)).toEqual([null, 'in the page']);
  });

  it('is in the page wherever it would take more than two rows over it', () => {
    app.rows = 3;

    expect(over(160 + GAP + TITLE - 1)).toEqual([null, 'in the page']);
  });

  it('says what it does once, wherever it goes, and is busy while a try is out', () => {
    over(400, { busy: true });
    expect(
      host.querySelector<HTMLElement>('[data-testid="demo.guestList.offline"]')?.dataset.busy,
    ).toBe('true');
    over(0);

    expect(new Set(app.said)).toEqual(new Set(['Offline · as of 09:36']));
  });

  it('has Still offline in it after a failed try and not once the next begins, said by it no second time', () => {
    const words = () => host.querySelector('[data-testid="demo.guestList.offline"]')?.textContent;
    over(400, { still: true });
    expect(words()).toBe('Still offline · as of 09:36');
    over(400, { busy: true });
    expect(words()).toBe('Offline · as of 09:36');

    expect(new Set(app.said)).toEqual(new Set(['Offline · as of 09:36']));
  });

  it('is over the page until a failed try’s longer words have no room, then in it until the band goes', () => {
    app.longer = 18;
    const left = 95 + 18 + GAP - 1;
    for (const part of [{}, { busy: true }]) expect(over(left, part)).toEqual(['2', '']);
    for (const part of [{ still: true }, { busy: true }, { still: true }, {}])
      expect(over(left, part)).toEqual([null, 'in the page']);
    over(left, { offlineAsOf: null });

    expect(over(left)).toEqual(['2', '']);
  });

  it('is over the page as it is where a failed try leaves it no smaller size either', () => {
    app.longer = 18;
    app.rows = 3;
    const left = 160 + GAP + TITLE;

    expect(over(left)).toEqual(['whole', '']);
    expect(over(left, { still: true })).toEqual([null, 'in the page']);
  });

  it('gives the box the words of a failed try from the start', () => {
    over(400);

    expect(
      host.querySelector<HTMLElement>('[data-testid="demo.guestList.offline"]')?.dataset.later,
    ).toBe('Still offline · as of 09:36');
  });

  it('has only the Try again that is seen watched for focus', () => {
    const views: (string | undefined)[] = [];
    const watched = {
      retryRef: (view: unknown) => {
        if (view != null) views.push((view as HTMLElement).dataset.testid);
      },
      held: { onFocus: vi.fn(), onBlur: vi.fn() },
    };
    over(400, { watched });
    act(() =>
      host
        .querySelector('[data-testid="demo.guestList.offline.retry"]')
        ?.dispatchEvent(new FocusEvent('focusin', { bubbles: true })),
    );

    expect(new Set(views)).toEqual(new Set(['demo.guestList.offline.retry']));
    expect(watched.held.onFocus).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['whole', 160 + 18 + GAP + TITLE, 'whole'],
    ['smaller from the start, where it would have to be', 160 + 18 + GAP + TITLE - 1, '2'],
    ['at the box’s own size', 95 + 18 + GAP, '2'],
  ])('stays in sight as a try fails, with focus on the same Try again: %s', (_, left, size) => {
    app.longer = 18;
    document.body.append(host);
    const again = () =>
      host.querySelector<HTMLElement>('[data-testid="demo.guestList.offline.retry"]');
    expect(over(left)).toEqual([size, '']);
    const pressed = again();
    act(() => pressed?.focus());
    over(left, { busy: true });
    const failed = over(left, { still: true });
    const { activeElement } = document;
    host.remove();

    expect(failed).toEqual([size, '']);
    expect(pressed).not.toBeNull();
    expect(activeElement).toBe(pressed);
  });

  it('is measured on an iPad alone, and only while it is there', () => {
    const measured = () => host.querySelector('[data-testid="measured"]')?.children.length ?? 0;
    draw({ offlineAsOf: '09:36' });
    expect(measured()).toBe(4);
    draw({ offlineAsOf: null });
    expect(measured()).toBe(0);
    draw({ offlineAsOf: '09:36' }, 'phone');

    expect(measured()).toBe(0);
  });
});
