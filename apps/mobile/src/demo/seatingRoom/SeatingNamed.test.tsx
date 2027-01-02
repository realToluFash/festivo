// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { LayoutChangeEvent } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanNotice } from './SeatingPadEmpty.tsx';
import { SeatingPadFrame } from './SeatingPadFrame.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { countsOf } from './seatingRoomRules.ts';
import { WEDDING } from './seatingRoomSample.ts';
import { Summary, Title } from './SeatingRoomTop.tsx';
import type { Language } from './seatingRoomWords.ts';
import { useEventHeld } from './useEventHeld.ts';

const device = vi.hoisted(() => ({ layout: 'portrait' }));

vi.mock('react-native', () => {
  const Box = ({
    children,
    style,
    testID,
  }: {
    children?: ReactNode;
    style?: unknown;
    testID?: string;
  }) => {
    const { display } = Object.assign({}, ...[style].flat(9).filter(Boolean)) as {
      display?: string;
    };

    return (
      <div data-testid={testID} hidden={display === 'none'}>
        {children}
      </div>
    );
  };

  return {
    Platform: { OS: 'ios', select: ({ ios }: { ios: unknown }) => ios },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    View: Box,
    Pressable: Box,
    ScrollView: Box,
  };
});
vi.mock('expo-router', () => ({ useRoute: () => ({ key: 'page' }), router: {} }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => device.layout }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../assistant/assistantModel.ts', () => ({ startOf: () => ({}) }));
vi.mock('../assistant/AssistantState.tsx', () => ({
  AssistantProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  jewelled: () => ({}),
}));
vi.mock('../events/EventFrame.tsx', () => ({
  EventSidebar: () => null,
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../overviewStages/AreaStrip.tsx', () => ({ AreaStrip: () => null }));
vi.mock('../overviewStages/RootBack.tsx', () => ({ RootBack: () => null }));
vi.mock('../overviewStages/useStageBell.tsx', () => ({
  useStageBell: () => ({
    onBell: () => undefined,
    bellRef: { current: null },
    place: null,
    covered: null,
  }),
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { View } = await import('react-native');

  return {
    AtFirstLine: View,
    Mark: () => null,
    PillWords: View,
    Words: View,
    useMarkSize: (size: number) => size,
    useTextScale: () => 1,
  };
});
vi.mock('../settings/Frame.tsx', () => ({
  Landscape: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./SeatingPadWords.tsx', () => ({ usePadGrown: () => false }));
vi.mock('./SeatingRoomFrame.tsx', async () => ({
  PageBar: () => null,
  SeatingBell: (await import('react')).createContext(null),
}));
vi.mock('./SeatingRoomNoPlan.tsx', () => ({ TablePicture: () => null }));
vi.mock('./SeatingRoomParts.tsx', () => ({
  INK2: '',
  InfoLine: ({ words, testID }: { words: string; testID: string }) => (
    <div data-testid={testID}>{words}</div>
  ),
  WideAction: () => null,
  shared: {},
}));

let host: HTMLElement;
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

function draw(what: ReactNode, language: Language = 'en') {
  act(() => root.render(<SpeechProvider language={language}>{what}</SpeechProvider>));
}

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

describe('the event a seating plan is for (sc-190524)', () => {
  it.each([
    ['portrait', false],
    ['landscape', true],
  ] as const)('is named on an iPad in %s, hidden: %s', (layout, hidden) => {
    device.layout = layout;
    draw(<SeatingPadFrame onElse={() => undefined}>{null}</SeatingPadFrame>);

    expect(at('demo.seatingPad.event')?.textContent).toMatch(/wedding\u00a0· /u);
    expect(at('demo.seatingPad.event')?.hidden).toBe(hidden);
  });

  it('is over a phone’s title until the frame has it', () => {
    draw(<Title titleRef={null} />);
    expect(at('demo.seatingRoom.event')?.textContent).toMatch(/wedding\u00a0· /u);

    draw(<Title titleRef={null} named={false} />);
    expect(at('demo.seatingRoom.event')).toBeNull();
  });
});

describe('the event under the bar', () => {
  let now: ReturnType<typeof useEventHeld>;

  function Held({ chooses }: { chooses: boolean }) {
    now = useEventHeld(chooses);

    return null;
  }

  const laid = (height: number) => ({ nativeEvent: { layout: { height } } }) as LayoutChangeEvent;
  const choosing = (chooses: boolean) => draw(<Held chooses={chooses} />);

  it('stands there while somebody is choosing and a row still fits, and goes with the choice', () => {
    choosing(false);
    act(() => now.onRoom(laid(420)));
    expect(now.held).toBe(false);

    choosing(true);
    expect(now.held).toBe(true);

    choosing(false);
    expect(now.held).toBe(false);
  });

  it('stays with the title where no row would fit', () => {
    choosing(false);
    act(() => now.onRoom(laid(160)));
    choosing(true);

    expect(now.held).toBe(false);
  });

  it('gives way once its own words have grown too tall', () => {
    choosing(true);
    act(() => now.onRoom(laid(200)));
    expect(now.held).toBe(true);

    act(() => now.onTall(laid(80)));
    expect(now.held).toBe(false);
  });
});

describe('somebody who may only look', () => {
  it.each([
    ['en', 'You have view-only access to this plan.'],
    ['es', 'Su acceso a este plano es de solo lectura.'],
    ['fr', 'Vous avez accès à ce plan en lecture seule.'],
    ['pt', 'O seu acesso a este plano é só de leitura.'],
  ] as const)('is not told of printing on a phone or an iPad, in %s', (language, words) => {
    draw(
      <>
        <Summary plan={WEDDING} counts={countsOf(WEDDING)} views />
        <PlanNotice kind="viewOnly" bottom={0} upright />
      </>,
      language,
    );

    expect(at('demo.seatingRoom.readOnly')?.textContent).toBe(words);
    expect(at('demo.seatingPad.viewOnly')?.textContent).toBe(words);
  });
});
