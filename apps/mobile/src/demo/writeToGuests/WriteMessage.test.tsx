// @vitest-environment jsdom
import { type ComponentProps, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { MessagePage } from './WriteMessage.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import type { StreamPage } from './WriteStream.tsx';
import { type Flow, reduce } from './writeFlow.ts';
import { GOES_AT, STARTS } from './writeStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const said = vi.hoisted(() => [] as string[]);

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  ReadOut: () => null,
  readOut: (words: string) => void said.push(words),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./WriteParts.tsx', () => ({
  Card: () => null,
  HelpLine: () => null,
  LinkButton: () => null,
  WideButton: () => null,
}));
vi.mock('./WriteFollowUp.tsx', () => ({ FollowUp: () => null, FollowTo: () => null }));
vi.mock('./WriteStream.tsx', () => ({
  StreamPage: ({ renderEntries }: ComponentProps<typeof StreamPage>) =>
    renderEntries({ squeezed: false, side: 20, keysUp: false }),
  BackPill: () => null,
  DayRule: () => null,
  Meta: () => null,
  SENT_GREEN: '#1E9A64',
}));
vi.mock('./WriteTalk.tsx', () => ({ Settle: () => null }));
vi.mock('./WriteWords.tsx', () => ({ MessageWords: () => null }));

let root: Root;

const draw = (flow: Flow) =>
  act(() => {
    const { page } = flow;
    const message = flow.messages.find((one) => page.kind === 'message' && one.id === page.id);
    if (message == null) throw new Error('No message is open.');
    root.render(
      <SpeechProvider language="en">
        <MessagePage
          message={message}
          flow={flow}
          act={() => undefined}
          sends
          cancelRef={null}
          whoRef={null}
          onBack={() => undefined}
          onWho={() => undefined}
          box={{
            bodyRef: { current: null },
            caretRef: { current: { at: 0, next: null } },
            insertRef: { current: null },
            sendRef: { current: null },
            typing: false,
          }}
        />
      </SpeechProvider>,
    );
  });
const countsDown = (from: Flow) => {
  let flow = from;
  draw(flow);
  for (let second = 0; second < 12; second += 1) {
    flow = reduce(flow, { do: 'tick' });
    draw(flow);
  }
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  said.length = 0;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('says the time left to cancel as it opens, and once more near its end (sc-224837)', () => {
  const pressed = reduce(STARTS['slow-send']().flow, {
    do: 'confirm',
    at: GOES_AT,
    without: null,
  });
  countsDown(reduce(pressed, { do: 'answered' }));

  expect(said).toEqual(['Sending in 10…', 'Sending in 3…']);
});

it('says it once where Check status finds only the end of it (sc-224837)', () => {
  const looking = reduce(STARTS['slow-check']().flow, { do: 'checkStatus' });
  countsDown(reduce(looking, { do: 'answered' }));

  expect(said).toEqual(['Sending in 3…']);
});
