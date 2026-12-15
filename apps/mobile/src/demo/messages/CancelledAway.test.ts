import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { AWAY, CANCELLED_AWAY_STATES, FOLLOW_UP_ON_REACHED } from './CancelledAway.ts';
import {
  ANSWER_SECONDS,
  GATES,
  awaySaidAtOpen,
  type Messages,
  MESSAGES_STATES,
  isAway,
  ownRowTime,
  ownThreads,
  reduce,
  sectionsOf,
  startOf,
} from './MessagesModel.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import { W } from './MessagesWords.ts';

function tickTo(m: Messages, ticks: number): Messages {
  let now = m;

  for (let at = 0; at < ticks; at += 1) now = reduce(now, { type: 'tick' });

  return now;
}

const topIds = (m: Messages) =>
  sectionsOf(m).top.map((id) => (id.kind === 'draft' ? id.id : id.key));

describe('a New message’s Cancel answered after the host moved on (ux #172989 on sc-172489)', () => {
  it('has its five states after Nothing ticked, each on the demo home', () => {
    const at = MESSAGES_STATES.indexOf('checkNoTicks') + 1;

    expect(MESSAGES_STATES.slice(at, at + 5)).toEqual([...CANCELLED_AWAY_STATES]);
    expect(
      MESSAGES_BOARDS.filter((board) =>
        (CANCELLED_AWAY_STATES as readonly string[]).includes(board.state),
      ).map((board) => board.href),
    ).toEqual(
      CANCELLED_AWAY_STATES.map((state) => `/demo/events/evt-wed-4?area=messages&state=${state}`),
    );
  });

  it('leaves the follow-up box as it was, and the cancelled New waits as its own row', () => {
    const m = startOf('newCancelledInFollowUp', false);

    expect(m.draft?.body).toBe(AWAY.followUp);
    expect(m.thread?.earlier[0]?.subject).toBe(AWAY.dinner.subject);
    expect(m.told).toBeNull();
    expect(isAway(m, 'new-2')).toBe(true);
    expect(topIds(m)).toContain('new-2');
  });

  it('leaves a second New’s To, Subject and words as they were', () => {
    const m = startOf('newCancelledInNew', true);

    expect(m.draft).toMatchObject({
      to: 'notReplied',
      subject: AWAY.reply.subject,
      cancelled: false,
    });
    expect(isAway(m, 'new-2')).toBe(true);
  });

  it('answered while the host writes another New, changes nothing in that box', () => {
    const start = startOf('countdown', true);
    const began = { ...start, draft: start.draft && { ...start.draft, time: '09:33' } };
    const counting = reduce(began, { type: 'cancelCountdown' });
    const elsewhere = reduce(counting, { type: 'newMessage', leaveOnItsWay: true });
    const typed = reduce(elsewhere, { type: 'subject', text: 'Coats' });
    const answered = tickTo(typed, ANSWER_SECONDS);
    const cancelled = answered.kept.find((one) => one.draft.cancelled);

    expect(answered.draft).toEqual(typed.draft);
    expect(answered.thread?.id).toBe(typed.thread?.id);
    expect(cancelled?.away).toBe(true);
    expect(cancelled?.draft.step).toBe('write');
  });

  it('opens from its row with its words and the cancelled line, the banner on a phone', () => {
    const phone = startOf('newCancelledOpened', false);

    expect(phone.draft).toMatchObject({
      subject: AWAY.band.subject,
      body: AWAY.band.body,
      to: 'coming',
      cancelled: true,
    });
    expect(phone.told).toBe(W.cancelled);
    expect(isAway(phone, 'new-2')).toBe(false);
    expect(startOf('newCancelledOpened', true).told).toBeNull();
  });

  it('keeps the follow-up being written in its own conversation', () => {
    const m = startOf('newCancelledOpened', true);
    const dinner = m.kept.find((one) => one.id === 'new-1');

    expect(dinner?.draft.body).toBe(AWAY.followUp);
    expect(dinner?.earlier[0]?.subject).toBe(AWAY.dinner.subject);
  });

  it.each([false, true])(
    'keeps the edited Message without a cancelled notice on reopening (wide=%s)',
    (wide) => {
      const opened = startOf('newCancelledOpened', wide);
      const dismissed = reduce(opened, { type: 'told', words: null });
      const edited = reduce(dismissed, { type: 'body', text: 'The band plays indoors.' });
      const elsewhere = reduce(edited, { type: 'openThread', id: 'new-1' });
      const reopened = reduce(elsewhere, { type: 'openThread', id: 'new-2' });

      expect(reopened.draft).toMatchObject({ body: 'The band plays indoors.', cancelled: false });
      expect(isAway(reopened, 'new-2')).toBe(false);
      expect(reopened.told).toBeNull();
    },
  );

  it('sets a second New aside as its own row, with no tag', () => {
    const m = startOf('newCancelledAside', true);
    const aside = ownThreads(m).find((one) => one.id === 'new-3');

    expect(m.thread?.id).toBe('new-2');
    expect(aside?.draft).toMatchObject({ subject: AWAY.reply.subject, cancelled: false });
    expect(isAway(m, 'new-3')).toBe(false);
  });

  it('lists the open New first, then the Cancelled rows, then a New set aside (qa7 #178597)', () => {
    expect(topIds(startOf('newCancelledInNew', true)).slice(0, 2)).toEqual(['new-3', 'new-2']);
    expect(topIds(startOf('newCancelledAside', true)).slice(0, 2)).toEqual(['new-2', 'new-3']);
  });

  it.each([false, true])('keeps the open New first once Send is pressed (wide=%s)', (wide) => {
    const sent = reduce(startOf('newCancelledInNew', wide), { type: 'send' });

    expect(sent.draft?.step).toBe('check');
    expect(topIds(sent).slice(0, 2)).toEqual(['new-3', 'new-2']);
  });

  it('lists the New set aside again first once the host opens it from its row', () => {
    const back = reduce(startOf('newCancelledAside', true), { type: 'openThread', id: 'new-3' });

    expect(topIds(back)[0]).toBe('new-3');
  });

  it('keeps two cancelled New messages as two rows, the latest sent first', () => {
    const m = startOf('newCancelledTwo', true);
    const top = topIds(m);

    expect(top.indexOf('new-3')).toBeLessThan(top.indexOf('new-2'));
    expect(isAway(m, 'new-2') && isAway(m, 'new-3')).toBe(true);
  });

  it('shows each cancelled row the time it was sent, though its box is back to writing', () => {
    const m = startOf('newCancelledTwo', true);
    const timeOf = (id: string) =>
      ownRowTime(m, id, ownThreads(m).find((one) => one.id === id)?.draft);

    expect(timeOf('new-2')).toBe('09:36');
    expect(timeOf('new-3')).toBe('09:38');
  });

  it('says Cancelled. on opening only the states where the Cancel is answered as the host writes', () => {
    expect(awaySaidAtOpen(startOf('newCancelledInFollowUp', true))).toBe(0);
    expect(awaySaidAtOpen(startOf('newCancelledInNew', true))).toBe(0);
    expect(awaySaidAtOpen(startOf('newCancelledTwo', true))).toBe(2);
  });

  it('gives a Cancel answered while the host is elsewhere the time its countdown began', () => {
    const start = startOf('countdown', true);
    const began = { ...start, draft: start.draft && { ...start.draft, time: '09:33' } };
    const counting = reduce(began, { type: 'cancelCountdown' });
    const elsewhere = reduce(counting, { type: 'newMessage', leaveOnItsWay: true });
    const answered = tickTo(elsewhere, ANSWER_SECONDS);
    const cancelled = answered.kept.find((one) => one.draft.cancelled);

    expect(cancelled?.draft.step).toBe('write');
    expect(ownRowTime(answered, cancelled?.id ?? '', cancelled?.draft)).toBe('09:33');
  });

  it('has New open the latest New set aside with words, never a Cancelled row (sc-173263)', () => {
    const left = reduce(startOf('newCancelledAside', true), { type: 'openThread', id: 'new-1' });
    const fromNew = reduce(left, { type: 'newMessage', latestWaiting: true });

    expect(fromNew.thread?.id).toBe('new-2');
    expect(fromNew.draft?.subject).toBe(AWAY.band.subject);
    expect(ownThreads(fromNew).some((one) => one.id === 'new-3')).toBe(true);

    const twice = reduce(reduce(fromNew, { type: 'openThread', id: 'new-1' }), {
      type: 'newMessage',
      latestWaiting: true,
    });

    expect(twice.thread?.id).toBe('new-2');

    const cancelledOnly = reduce(startOf('newCancelledTwo', true), {
      type: 'newMessage',
      latestWaiting: true,
    });

    expect(['new-2', 'new-3']).not.toContain(cancelledOnly.thread?.id);
    expect(cancelledOnly.draft?.subject).toBe('');
    expect(isAway(cancelledOnly, 'new-2') && isAway(cancelledOnly, 'new-3')).toBe(true);
  });

  it('does not keep a New with no words the host leaves (sc-173263)', () => {
    const left = reduce(startOf('newCancelledAside', true), { type: 'openThread', id: 'new-1' });
    const blank = reduce(left, { type: 'newMessage' });
    const before = ownThreads(left).map((one) => one.id);
    const away = reduce(blank, { type: 'openThread', id: 'new-1' });

    expect(blank.draft?.subject).toBe('');
    expect(
      ownThreads(away)
        .map((one) => one.id)
        .sort(),
    ).toEqual(before.sort());
    expect(ownThreads(away).some((one) => one.draft.subject === '' && one.draft.body === '')).toBe(
      false,
    );
  });

  it('has Write to them start a blank New, leaving a waiting New and its To alone (sc-173263)', () => {
    const left = reduce(startOf('newCancelledAside', true), { type: 'openThread', id: 'new-1' });
    const waitingTo = ownThreads(left).find((one) => one.id === 'new-2')?.draft.to;
    const written = reduce(reduce(left, { type: 'newMessage' }), {
      type: 'chooseTo',
      to: 'notReplied',
    });

    expect(written.thread?.id).not.toBe('new-2');
    expect(written.draft?.subject).toBe('');
    expect(ownThreads(written).find((one) => one.id === 'new-2')?.draft).toMatchObject({
      subject: AWAY.band.subject,
      to: waitingTo,
    });
  });
});

describe('a follow-up’s Cancel answered on its own Who it reached (dev #174751 on sc-172489)', () => {
  it('follows the five New states on the demo home', () => {
    const at = MESSAGES_STATES.indexOf('checkNoTicks') + 1 + CANCELLED_AWAY_STATES.length;

    expect(MESSAGES_STATES[at]).toBe(FOLLOW_UP_ON_REACHED);
  });

  it('leaves Who it reached open with no banner, and Back finds the words in the box', () => {
    const start = startOf(FOLLOW_UP_ON_REACHED, false);
    expect(start.open).toEqual({ kind: 'reached', of: 'draft' });

    const answered = tickTo(start, ANSWER_SECONDS);
    expect(answered.open).toEqual({ kind: 'reached', of: 'draft' });
    expect(answered.draft).toMatchObject({ step: 'write', body: GATES, cancelled: true });
    expect(answered.told).toBeNull();

    const back = reduce(answered, { type: 'back' });
    expect(back.open).toEqual({ kind: 'draft' });
    expect(back.draft).toMatchObject({ step: 'write', body: GATES, cancelled: true });
  });

  it('says Cancelled. on Who it reached with no banner, and holds the banner and focus for Back', () => {
    const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
    const heldOnReached =
      /if \(onReached\) \{\s*readOut\(W\.cancelledSaid\);\s*cancelledBehind\.current = true;\s*return;\s*\}/gu;

    expect(screen.match(heldOnReached)).toHaveLength(2);
    expect(screen).toMatch(
      /if \(onReached \|\| !cancelledBehind\.current\) return;\s*cancelledBehind\.current = false;\s*if \(m\.open\?\.kind !== 'draft' \|\| draft\?\.cancelled !== true\) return;\s*if \(phone\) dispatch\(\{ type: 'told', words: W\.cancelled \}\);\s*setTimeout\(\(\) => focusChecked\(bodyRef\), 350\);/u,
    );
  });
});
