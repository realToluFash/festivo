// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SeatingRoomFrame } from './SeatingRoomFrame.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';

interface BoxProps {
  children?: ReactNode;
  testID?: string;
  onPress?: () => void;
}

const app = vi.hoisted(() => ({ went: [] as string[], back: () => undefined as void }));
const { Box } = vi.hoisted(() => ({
  Box: ({ children, testID, onPress }: BoxProps) => (
    <div data-testid={testID} onClick={onPress}>
      {children}
    </div>
  ),
}));

vi.mock('expo-router', () => ({
  useRoute: () => ({ key: 'page' }),
  router: { dismissTo: (href: string) => void app.went.push(href) },
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android', select: ({ android }: { android?: unknown }) => android },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Pressable: Box,
  View: Box,
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 60, tabBarFoot: () => 0 }));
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
vi.mock('../phoneFoot.tsx', () => ({ PhoneFoot: Box }));
vi.mock('../assistant/AssistantState.tsx', () => ({ AssistantProvider: Box }));
vi.mock('../assistant/assistantModel.ts', () => ({ startOf: () => ({}) }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ jewelled: () => ({}) }));
vi.mock('../events/EventFrame.tsx', () => ({
  EventBar: () => null,
  MoreSheet: () => null,
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  BarWords: Box,
  Dots: () => null,
  Mark: () => null,
  Words: Box,
}));
vi.mock('../overviewStages/useAssistantWord.ts', () => ({
  useAssistantWord: () => ({ worded: true, widthOf: () => undefined }),
}));
vi.mock('../OfflineBandBox.tsx', () => ({ useBrokenAtDot: () => ({ fitted: true, drawn: null }) }));
vi.mock('./SeatingRoomBar.tsx', () => ({ TWICE: 2 }));
vi.mock('./useListPlaces.ts', () => ({ EDGE_FADE: 28 }));
vi.mock('./seatingInEvent.ts', async () => ({
  SeatingInEvent: (await import('react')).createContext(null),
  useToArea: () => () => undefined,
  useTold: () => ({ event: { id: 'evt-wed-4' } }),
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  app.went = [];
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function draw(closes: (() => void) | null = null) {
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <SeatingRoomFrame
          offline={false}
          named={false}
          stays={false}
          closes={closes}
          onNamed={() => undefined}
          onElse={() => undefined}
        >
          {null}
        </SeatingRoomFrame>
      </SpeechProvider>,
    ),
  );
}

it('goes to Events by the bar’s Back and by Android’s own (OV-44)', () => {
  draw();
  act(app.back);
  expect(app.went).toEqual(['/demo/overview-stages-events']);
  act(() => host.querySelector<HTMLElement>('[data-testid="demo.seatingRoom.back"]')?.click());

  expect(app.went).toEqual(['/demo/overview-stages-events', '/demo/overview-stages-events']);
});

it('puts down the guest or chair picked before it leaves the event (sc-190507)', () => {
  const cancel = vi.fn();
  draw(cancel);
  act(app.back);

  expect(cancel).toHaveBeenCalledOnce();
  expect(app.went).toEqual([]);
});
