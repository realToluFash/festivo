import { type ReactNode, isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { type Talk, partsOf } from './Conversation.tsx';
import { type Action, type Messages, reduce, startOf } from './MessagesModel.ts';

const { parts } = vi.hoisted(() => ({
  /** Stand-ins that draw nothing and keep their names, so the tree says what the conversation would show. */
  parts: (...names: string[]) =>
    Object.fromEntries(
      names.map((name) => [name, Object.defineProperty(() => null, 'name', { value: name })]),
    ),
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: () => null,
}));
vi.mock('../../components/AlertLine.tsx', () => parts('ReadOutAlertLine'));
vi.mock('../../components/ReadOut.tsx', () => parts('readOut'));
vi.mock('../../components/Field.tsx', () => parts('focusChecked'));
vi.mock('../../components/screenReaderFocus.ts', () => parts('moveScreenReaderFocus'));
vi.mock('../../steps/Lines.tsx', () => parts('DemoOnly'));
vi.mock('../../components/Text.tsx', () => parts('Text'));
vi.mock('../../components/SettingsParts.tsx', () => parts('Avatar'));
vi.mock('../../components/Summary.tsx', () => parts('TextAction'));
vi.mock('../../components/messages/BigButton.tsx', () => parts('BigButton'));
vi.mock('../../components/messages/Composer.tsx', () => parts('RefusedLine'));
vi.mock('../../components/messages/StopWritingParts.tsx', () =>
  parts('MoreActions', 'StoppedInset'),
);
vi.mock('../../components/messages/UnconfirmedCancelLine.tsx', () =>
  parts('UnconfirmedCancelLine'),
);
vi.mock('./UnsureStatus.tsx', () => parts('UnsureStatus', 'useBesideSaid'));
vi.mock('./CheckCard.tsx', () => parts('CancelAsk', 'CheckCard', 'ResendCheck'));
vi.mock('./Composers.tsx', () =>
  parts(
    'AnswerBox',
    'AnswerLines',
    'MiniComposer',
    'NewComposer',
    'PreviewBar',
    'SendButton',
    'ToHead',
  ),
);
vi.mock('./HeldPage.tsx', () => parts('HeldSentLine'));
vi.mock('./MessagesList.tsx', () => parts('GroupTile'));
vi.mock('./Preview.tsx', () => parts('Preview'));
vi.mock('./RefusedSave.tsx', () => parts('RefusedSave'));
vi.mock('./SoirelyStopParts.tsx', () => parts('StopNotice', 'StopRefusalLine'));
vi.mock('./NoticeParts.tsx', () =>
  parts('NoManageCard', 'NoticeAsk', 'RefusedLines', 'WindowClosed', 'noticeExtras'),
);
vi.mock('./TapParts.tsx', () => parts('tapParts'));
vi.mock('./HoldTop.tsx', () => parts('Held'));
vi.mock('./Stream.tsx', () =>
  parts(
    'CountdownLine',
    'DayRule',
    'FailedLine',
    'GuestBubble',
    'HostBubble',
    'NotCancelledLine',
    'NotSentBeside',
    'PausedLine',
    'Receipt',
    'SendingLine',
    'SoirelyCard',
    'StatusLine',
    'Stub',
    'SystemLine',
  ),
);
vi.mock('./AutomaticSent.tsx', () => parts('autoSentParts'));

const WORDS = 'Use the north gate.';
const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);

function partsFor(m: Messages, wide: boolean) {
  if (m.open == null || m.open.kind === 'reached') throw new Error('no conversation open');
  const talk = {
    m,
    wide,
    columns: wide,
    closed: null,
    locale: 'en-US',
    dispatch: () => undefined,
    refFor: () => () => undefined,
  } as unknown as Talk;

  return partsOf(talk, m.open);
}

/** The names of the components drawn, and the text each system line is given. */
function drawn(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(drawn);
  if (!isValidElement<{ children?: ReactNode; text?: string }>(node)) return [];
  const name = typeof node.type === 'function' ? [node.type.name] : [];

  return [
    ...name,
    ...(node.props.text == null ? [] : [node.props.text]),
    ...drawn(node.props.children),
  ];
}

const followLine = /^A follow-up goes to/u;

describe.each(['parking', 'invite'] as const)(
  'a follow-up started on %s while its resend is checked (sc-199878)',
  (key) => {
    const written = run(
      startOf(null, false),
      { type: 'open', open: { kind: 'many', key } },
      { type: 'followUp', base: key },
      { type: 'body', text: WORDS },
    );
    const checking = run(
      written,
      { type: 'open', open: { kind: 'reached', of: key } },
      { type: 'open', open: { kind: 'many', key } },
      { type: 'resending', open: true, of: key },
    );

    it.each([false, true])('hides its line, its To row and its composer (wide: %s)', (wide) => {
      const before = partsFor(written, wide);
      expect(before.head).toBeDefined();
      expect(before.foot).toBeDefined();
      expect(drawn(before.stream).some((one) => followLine.test(one))).toBe(true);

      expect(checking.resending).toBe(true);
      const now = partsFor(checking, wide);
      const names = drawn(now.stream);
      expect(names).toContain('Resend');
      expect(names.some((one) => followLine.test(one))).toBe(false);
      expect(names.filter((one) => one === 'DayRule')).toHaveLength(1);
      expect(now.head).toBeUndefined();
      expect(now.send).toBeUndefined();
      expect(now.foot).toBeUndefined();
    });

    it('brings its words back as the check closes', () => {
      const closed = run(checking, { type: 'resending', open: false });

      expect(closed.draft?.body).toBe(WORDS);
      expect(partsFor(closed, false).head).toBeDefined();
    });
  },
);
