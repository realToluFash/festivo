// @vitest-environment jsdom
import { type ReactElement, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shell, touchIsKept } from '../addingGuests/drawnForTests.tsx';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { LayerBody } from './WriteLayer.tsx';
import { MessagesList } from './WriteList.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import { TAB_STARTS } from './tabStates.ts';
import { type Act, type Flow, reduce } from './writeFlow.ts';
import { missedLine } from './scheduleAttempt.ts';
import { type StateKey, GOES_AT, STARTS } from './writeStates.ts';
import { LANGUAGES, type Language, speechIn, story } from './writeWords.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(1),
}));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
  useScreenReaderOn: () => shell.reader,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../guestList/GuestListParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useLayerScroll: () => ({
    offset: { current: 0 },
    handlers: {},
    laidOut: () => undefined,
    resized: () => undefined,
    screenScroll: null,
  }),
  usePullToClose: () => ({}),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./WritePicture.tsx', () => ({ BubblesPicture: () => null }));
vi.mock('./WriteTalk.tsx', () => ({ talkName: () => '' }));
vi.mock('./WriteFrame.tsx', () => ({ useFoot: () => 130, useGutter: () => 20 }));
const room = vi.hoisted(() => ({ stays: true }));
vi.mock('./useHeadRoom.ts', () => ({ useHeadRoom: () => room }));

const FADE_AT = 700;

let host: HTMLElement;
let root: Root;

const nothing = () => undefined;

function List({ flow }: { flow?: Flow }) {
  const start = STARTS.scrolled();

  return (
    <MessagesList
      flow={flow ?? start.flow}
      stage={start.stage}
      conversations={start.conversations}
      automatic={<i data-testid="automatic" />}
      named={<b>Adaeze & Tunde’s wedding</b>}
      sends={start.sends}
      scrolled={false}
      selected={null}
      acts={{
        onNew: nothing,
        onDraft: nothing,
        onMessage: nothing,
        onTalk: nothing,
        onWaiting: nothing,
        onElse: nothing,
        onMakeLive: nothing,
      }}
      titleRef={null}
      newRef={null}
    />
  );
}

const Opened = () => (
  <LayerBody foot={130} testID="demo.write.detail">
    <i data-testid="line" />
  </LayerBody>
);

const at = (testID: string) => {
  const view = host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
  if (view == null) throw new Error(`${testID} is not drawn.`);

  return view;
};
const draw = (page: ReactElement, tall: number | null, language: Language = 'en') =>
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        <PhoneFoot tall={tall}>
          {page}
          <TabFade testID="fade" />
        </PhoneFoot>
      </SpeechProvider>,
    ),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(HTMLElement.prototype, {
    measureInWindow(this: HTMLElement, tell: (...box: number[]) => void) {
      tell(0, this.dataset.testid === 'fade' ? FADE_AT : 0, 375, 112);
    },
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  shell.reader = false;
  Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  vi.unstubAllGlobals();
});

it('holds the event and the title over the list, or lets them go up with it', () => {
  const inList = () => at('demo.write.list').textContent ?? '';
  draw(<List />, 112);
  expect(inList()).not.toContain('Adaeze');
  expect(host.textContent).toMatch(/^Adaeze & Tunde’s weddingMessages/u);

  room.stays = false;
  draw(<List />, 112);
  expect(inList()).toMatch(/^Adaeze & Tunde’s weddingMessages/u);
  expect(host.textContent?.match(/Adaeze/gu)).toHaveLength(1);
  room.stays = true;
});

it('says in a message’s row where its Send is, and how long is left to cancel (sc-224837)', () => {
  const rows = (...acts: readonly Act[]) => {
    draw(<List flow={acts.reduce(reduce, STARTS['slow-send']().flow)} />, null);

    return (host.textContent ?? '').replaceAll('\u00a0', ' ');
  };
  const send: Act = { do: 'confirm', at: '2026-10-24T08:41:00Z', without: null };
  expect(rows(send)).toContain('To Coming · 64 guests · Waiting for confirmation…');
  const open = rows(send, { do: 'answered' }, { do: 'tick' });

  expect(open).toContain('To Coming · Sending in 9…');
  expect(open).not.toContain('Waiting for confirmation');
});

it.each(LANGUAGES)('lets a whole sentence wrap in a message’s row: %s (sc-224837)', (language) => {
  const row = (state: StateKey, ...acts: readonly Act[]) => {
    draw(<List flow={acts.reduce(reduce, STARTS[state]().flow)} />, null, language);

    return at('demo.write.list').textContent ?? '';
  };
  const { t } = speechIn(language);
  const left = { do: 'edit' } as const;

  expect(row('slow-check', left)).toContain(t('eventMessages.sendUnconfirmed'));
  expect(row('slow-check', { do: 'checkStatus' }, left)).toContain(
    t('eventMessages.checkingStatus'),
  );
  expect(row('slow-unread-reopened')).toContain(story(t, 'sendClosedUnread'));
});

it.each(LANGUAGES)(
  'says above Automatic messages that a check left running found a refusal: %s (sc-219202)',
  (language) => {
    const left = (['checkStatus', 'edit', 'checked'] as const)
      .map((what): Act => ({ do: what }))
      .reduce(reduce, STARTS['schedule-unsure-refused']().flow);
    draw(<List flow={left} />, null, language);
    const row = at(`demo.write.${left.drafts[0]?.id}`);
    const words = missedLine(speechIn(language), { why: 'refused', goesAt: GOES_AT });

    expect(row.textContent).toContain(words);
    expect(row.getAttribute('aria-label')).toContain(words);
    expect(row.compareDocumentPosition(at('automatic'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  },
);

it('counts a follow-up down on the row of the message it follows, with no row of its own (sc-213302)', () => {
  const counting = (
    [{ do: 'send' }, { do: 'confirm', at: '2026-10-24T08:41:00Z', without: null }] as const
  ).reduce(reduce, TAB_STARTS['follow-up']().flow);
  const follows = counting.messages.find((one) => one.state === 'counting');
  draw(<List flow={counting} />, null);

  expect(at('demo.write.message.shuttles').textContent?.replaceAll('\u00a0', ' ')).toContain(
    'Sending in 10…',
  );
  expect(host.querySelector(`[data-testid="demo.write.message.${follows?.id}"]`)).toBeNull();
});

describe.each([
  ['the list', <List key="list" />, 'demo.write.list', 'demo.write.conversation.unknown'],
  ['a message', <Opened key="opened" />, 'demo.write.detail', 'line'],
])('the foot of Messages: %s (sc-190505)', (_, page, scroll, row) => {
  it('keeps a touch from what is under the fade, on a phone alone', () => {
    draw(page, 112);
    expect([touchIsKept(at(row), FADE_AT - 1), touchIsKept(at(row), FADE_AT)]).toEqual([
      false,
      true,
    ]);
    draw(page, null);

    expect(touchIsKept(at(row), FADE_AT)).toBe(false);
  });

  it('ends over the fade for a screen reader', () => {
    shell.reader = true;
    draw(page, 112);

    expect(at(scroll).dataset.under).toBe('112');
  });
});
