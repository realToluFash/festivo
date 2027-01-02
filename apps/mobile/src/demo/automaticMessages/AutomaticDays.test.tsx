// @vitest-environment jsdom
import { type ReactElement, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import { inboxOf } from './automaticInbox.ts';
import { dayWords } from './automaticLines.ts';
import { LaterInbox } from './AutomaticInbox.tsx';
import { warningsOf } from './automaticPaid.ts';
import { OffDialog } from './AutomaticOff.tsx';
import { offQuestion } from './automaticRules.ts';
import { AutomaticSpeech } from './AutomaticSpeech.tsx';
import { STARTS } from './automaticStates.ts';
import { AutomaticSummary } from './AutomaticSummary.tsx';
import { CreditsNotice } from './AutomaticTimeline.tsx';
import { MessagesList } from '../writeToGuests/WriteList.tsx';
import { type Message, sent } from '../writeToGuests/writeFlow.ts';
import { STARTS as WRITTEN } from '../writeToGuests/writeStates.ts';
import { type Language, speechIn } from './automaticWords.ts';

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
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => false }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../guestList/GuestListParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../layerHooks.ts', () => ({
  useArrival: () => null,
  useLayerScroll: () => ({}),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => ({
  ...(await drawn()).MARKS,
  JewelDisc: () => null,
  Words: ({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) => (
    <i data-lines={numberOfLines}>{children}</i>
  ),
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteFrame.tsx', () => ({ useFoot: () => 0 }));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ children }: { children: ReactNode }) => children,
  useWholeWindow: () => shell.window,
}));
vi.mock('../writeToGuests/WriteTalk.tsx', () => ({ talkName: () => '' }));
vi.mock('../writeToGuests/WritePicture.tsx', () => ({ BubblesPicture: () => null }));
vi.mock('./AutomaticRail.tsx', () => ({ Rail: () => null }));
vi.mock('./AutomaticReplyBy.tsx', () => ({ ReplyBySaved: () => null }));

const DAY = { en: 'Wed 28 Oct', es: 'mié, 28 oct', fr: 'mer. 28 oct.', pt: 'quarta, 28/10' };

let host: HTMLElement;
let root: Root;

const draw = (part: ReactElement, language: Language = 'en') => {
  act(() =>
    root.render(
      <AutomaticSpeech language={language} event={undefined}>
        {part}
      </AutomaticSpeech>,
    ),
  );

  return host.textContent ?? '';
};
const kept = (words: string) => words.replaceAll(' ', '\u00a0');
const linesOf = (title: string) =>
  [...host.querySelectorAll<HTMLElement>('[data-lines]')].find((one) => one.textContent === title)
    ?.dataset.lines;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  shell.stacked = false;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('a day inside a sentence stays on one line (AM-14)', () => {
  const { setup } = STARTS['few-credits']();
  const [warning] = warningsOf(setup);
  const notice = () => warning != null && <CreditsNotice warning={warning} heard testID="notice" />;

  it.each(['en', 'es', 'fr', 'pt'] as const)('in the credits warning, in %s', (language) => {
    const said = draw(<>{notice()}</>, language);
    expect(said).toContain(kept(DAY[language]));
    expect(said).not.toContain(DAY[language]);
    expect(host.querySelector('[aria-label]')?.ariaLabel).toContain(DAY[language]);
  });

  it.each(['fr', 'pt'] as const)('with e-mail whole beside it, in %s', (language) => {
    expect(draw(<>{notice()}</>, language)).toContain('e-\u2060mails');
    expect(host.querySelector('[aria-label]')?.ariaLabel).toContain('e-mails');
  });

  const summary = (
    <AutomaticSummary setup={setup} loading={false} open={false} onPress={() => {}} ref={null} />
  );

  it('in the way in from Messages, whose spoken words keep their spaces', () => {
    expect(draw(summary)).toContain(kept(DAY.en));
    expect(host.querySelector('[aria-label]')?.ariaLabel).toContain(DAY.en);
  });

  it.each(['en', 'es', 'fr', 'pt'] as const)(
    'in the follow-up kept when reminders are turned off, in %s',
    (language) => {
      const { setup } = STARTS['turning-off-requested']();
      const question = offQuestion(setup, 'reminders');
      const [ask] = question?.saved ?? [];
      if (question == null || ask == null) throw new Error('No follow-up is kept.');
      const date = dayWords(speechIn(language), ask.day);
      const said = draw(<OffDialog question={question} act={() => {}} />, language);

      expect(said).toContain(kept(date));
    },
  );

  it('until larger text needs every place to break', () => {
    shell.stacked = true;
    expect(draw(summary)).toContain(DAY.en);
  });

  it.each(['en', 'es', 'fr', 'pt'] as const)(
    'at every size in the credits warning, whose words step down before one breaks, in %s',
    (language) => {
      shell.stacked = true;
      expect(draw(<>{notice()}</>, language)).toContain(kept(DAY[language]));
      expect(host.querySelector<HTMLElement>('[data-testid="notice"]')?.dataset.whole).toBe('true');
    },
  );
});

it('lets the title of a message that went by itself take all the lines it needs (AM-16)', () => {
  const { setup } = STARTS['before-sent']();
  const inbox = inboxOf(setup);
  if (inbox == null) throw new Error('Nothing has gone by itself.');
  draw(
    <LaterInbox
      setup={setup}
      inbox={inbox}
      receipt={null}
      onReceipt={() => {}}
      rowRef={() => () => undefined}
      onElse={() => {}}
    />,
  );

  expect(linesOf('Automatic · Before you come')).toBe('0');
  expect(linesOf('Automatic · Reminders to answer')).toBe('0');
});

it('gives the title of a sent message its lines, and one to be sent a single line (AM-16)', () => {
  const { flow } = WRITTEN.scrolled();
  const [scheduled] = flow.messages;
  if (scheduled == null) throw new Error('Nothing is scheduled.');
  const { title } = scheduled.written;
  const nothing = () => undefined;
  const list = (message: Message) => (
    <MessagesList
      flow={{ ...flow, messages: [message] }}
      stage="planning"
      conversations={false}
      sends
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
      automatic={null}
      titleRef={null}
      newRef={null}
    />
  );

  draw(list(scheduled));
  expect(linesOf(title)).toBe('1');
  draw(list(sent(flow, scheduled).message));
  expect(linesOf(title)).toBe('0');
});
