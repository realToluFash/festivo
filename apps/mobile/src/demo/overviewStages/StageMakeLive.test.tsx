// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type RefObject, act, useEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StageFrame } from './StageFrame.tsx';
import { OverviewStagesScreen } from './StageScreen.tsx';
import { type StageState, WORDS } from './overviewStagesRules.ts';

const drawn = vi.hoisted(() => ({
  frame: null as unknown,
  frames: 0,
  tells: [] as string[],
  focusBack: [] as unknown[],
}));

vi.mock('expo-router', () => ({
  router: {},
  useFocusEffect: () => undefined,
  useNavigation: () => ({}),
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('react-native', () => ({
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  Modal: ({
    visible,
    onRequestClose,
    children,
  }: {
    visible: boolean;
    onRequestClose: () => void;
    children: ReactNode;
  }) =>
    visible && (
      <div data-testid="question">
        <button data-testid="systemBack" onClick={onRequestClose} />
        {children}
      </div>
    ),
  Platform: { OS: 'android' },
  Pressable: () => null,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 3.571 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 0 }),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: (words: string) => drawn.tells.push(words) }),
  useShellLayout: () => 'phone',
}));
vi.mock('../../components/EscapeAsBack.tsx', () => ({ EscapeAsBack: () => null }));
vi.mock('../../components/EventField.tsx', () => ({}));
vi.mock('../../components/Glyph.tsx', () => ({}));
vi.mock('../../components/MomentPick.tsx', () => ({}));
vi.mock('../../components/ReadOut.tsx', () => ({}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({}));
vi.mock('../../components/SecurityTwoFactor.tsx', () => ({}));
vi.mock('../../components/Sheet.tsx', () => ({
  SilentWindowName: () => null,
  useFocusBack: (open: boolean, opener: RefObject<unknown>) => {
    const was = useRef(open);
    useEffect(() => {
      if (was.current && !open) drawn.focusBack.push(opener.current);
      was.current = open;
    }, [open, opener]);
  },
  useWindowTurn: (shown: boolean) => ({ shown, gone: () => undefined }),
}));
vi.mock('../../components/Summary.tsx', () => ({
  ASK_WIDTH: 340,
  AskLayer: ({
    title,
    keep,
    confirm,
    onKeep,
    onConfirm,
  }: {
    title: string;
    keep: { label: string };
    confirm: { label: string };
    onKeep: () => void;
    onConfirm: () => void;
  }) => (
    <>
      <h1>{title}</h1>
      <button onClick={onKeep}>{keep.label}</button>
      <button onClick={onConfirm}>{confirm.label}</button>
    </>
  ),
}));
vi.mock('../../components/Text.tsx', () => ({}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, tabBarFoot: () => 12 }));
vi.mock('../../openSheets.ts', () => ({ useOpenSheet: () => undefined }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../updateRequired.ts', () => ({ useModalOpen: (open: boolean) => open }));
vi.mock('../events/EventEdits.tsx', () => ({ EditScreen: () => null }));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../messages/SoirelyStopParts.tsx', () => ({}));
vi.mock('../messages/WaitBlock.tsx', () => ({}));
vi.mock('../messages/WhatsAppParts.tsx', () => ({}));
vi.mock('./StageCards.tsx', () => ({}));
vi.mock('./StageCover.tsx', () => ({}));
vi.mock('./StageCovering.tsx', async () => {
  const { useState } = await import('react');

  return {
    useCovering: () => ({ panel: null }),
    useVisitEvent: (seen: { told: object }) => {
      const [told, setTold] = useState(seen.told);

      return { told, setTold, bar: null };
    },
  };
});
vi.mock('./StageDoors.tsx', () => ({}));
vi.mock('./StageMarks.tsx', async () => ({ Grown: (await import('react')).createContext(1) }));
vi.mock('./StageToast.tsx', () => ({}));
vi.mock('./StageFrame.tsx', () => ({
  StageFrame: function Frame(props: ComponentProps<typeof StageFrame>) {
    drawn.frame = props;
    useEffect(() => {
      drawn.frames += 1;
    }, []);

    return null;
  },
}));

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(drawn, { frame: null, frames: 0, tells: [], focusBack: [] });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const frame = () => drawn.frame as ComponentProps<typeof StageFrame>;
const makeLive = { called: 'Make live' } as unknown as ViewInstance;
const ask = (state: StageState) => {
  act(() => root.render(<OverviewStagesScreen state={state} atEnd={false} event={null} />));
  act(() => frame().open('makeLive', makeLive));
};
const press = (words: string) =>
  act(() => {
    const button = [...host.querySelectorAll('button')].find(
      (one) => one.textContent === words || one.dataset.testid === words,
    );
    if (button == null) throw new Error(`There is no ${words} to press.`);
    button.click();
  });
const question = () => host.querySelector('h1')?.textContent ?? null;

describe('Make live’s question (sc-190512)', () => {
  it.each([
    ['setup', 'Make Adaeze & Tunde’s wedding live?'],
    ['setupTobe', 'Make Adaeze & Tobe’s wedding live?'],
    ['setupLongWord', 'Make Oluwadamilare’s birthday live?'],
  ] as const)('names %s’s event in full', (state, title) => {
    ask(state);

    expect(question()).toBe(title);
  });

  it.each(['Not yet', 'systemBack'])(
    '%s goes back to the same draft, at the same place, with focus on what opened it',
    (way) => {
      ask('setup');
      const before = frame().event;
      press(way);

      expect(question()).toBeNull();
      expect(frame().event).toBe(before);
      expect([frame().fromTop, drawn.frames, drawn.tells]).toEqual([0, 1, []]);
      expect(drawn.focusBack).toEqual([makeLive]);
    },
  );

  it('publishes that event alone, says so, and has the page bring Send invitations into view', () => {
    ask('setupTobe');
    press('Make live');
    expect(frame().fromTop).toBe(0);
    act(() => void vi.runAllTimers());

    expect([question(), frame().fromTop, drawn.tells]).toEqual([null, 1, [WORDS.madeLive]]);
    expect([frame().event.name, frame().event.stage]).toEqual([
      'Adaeze & Tobe’s wedding',
      'planning',
    ]);
    expect(frame().event.needs.rows[0]?.key).toBe('invite');
  });
});
