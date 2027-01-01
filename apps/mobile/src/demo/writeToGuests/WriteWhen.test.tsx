// @vitest-environment jsdom
import { type ReactNode, act, useEffect, useReducer } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SpeechProvider } from './WriteSpeech.tsx';
import { WhenSheet } from './WriteWhen.tsx';
import { missedLine } from './scheduleAttempt.ts';
import { type Flow, FRESH, reduce, startFlow } from './writeFlow.ts';
import { type Language, LANGUAGES, speechIn } from './writeWords.ts';

const { Drawn } = vi.hoisted(() => ({
  Drawn: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <div data-testid={testID} onClick={onPress}>
      {children}
    </div>
  ),
}));

vi.mock('react-native', () => ({
  Pressable: Drawn,
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../datePicker/MomentPick.tsx', () => ({
  PickerLayer: () => null,
  pick: () => undefined,
  rememberOpener: () => undefined,
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  Notice: ({ words, testID }: { words: string; testID: string }) => (
    <p data-testid={testID}>{words}</p>
  ),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
}));
vi.mock('../layerHooks.ts', () => ({ useArrival: () => ({ current: null }) }));
vi.mock('./WriteLayer.tsx', () => ({ LayerBody: Drawn, Over: Drawn }));
vi.mock('./WriteParts.tsx', () => ({
  ErrorLine: () => null,
  HelpLine: () => null,
  SheetBar: () => null,
  WideButton: Drawn,
}));

let host: HTMLElement;
let root: Root;
let left: Flow;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const START = startFlow({
  people: [],
  added: [],
  saved: [],
  page: { kind: 'compose' },
  sheet: 'when',
  written: { ...FRESH, wire: 'Please reply' },
  refusals: 1,
});

function Sheet({ opensAt }: { opensAt: string }) {
  const [flow, move] = useReducer(reduce, START);
  useEffect(() => {
    left = flow;
  }, [flow]);

  return <WhenSheet flow={flow} act={move} opensAt={opensAt} />;
}

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

it.each(LANGUAGES)(
  'says in the app’s words that a message was not scheduled, and keeps it: %s (sc-190518)',
  (language: Language) => {
    const { event } = speechIn(language);
    const opensAt = new Date(Date.parse(event.now) + 3_600_000).toISOString();
    act(() =>
      root.render(
        <SpeechProvider language={language}>
          <Sheet opensAt={opensAt} />
        </SpeechProvider>,
      ),
    );
    const date = at('demo.write.when.date')?.textContent ?? '';
    const time = at('demo.write.when.time')?.textContent ?? '';
    act(() => at('demo.write.when.schedule')?.click());

    const speech = speechIn(language);
    const { t } = speech;
    const shown = {
      date: date.replace(t('eventMessages.dateLabel'), ''),
      time: time.replace(t('eventMessages.timeLabel'), ''),
    };
    expect(shown.date).not.toBe('');
    expect(left.missed && missedLine(speech, left.missed)).toBe(
      t('eventMessages.scheduleOffline', shown),
    );
    expect([left.sheet, left.written.wire, left.messages]).toEqual(['check', 'Please reply', []]);
  },
);
