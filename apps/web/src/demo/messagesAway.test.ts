import { describe, expect, it } from 'vitest';

import {
  type Inbox,
  MW,
  changed,
  draftOf,
  latestWaitingNew,
  litOf,
  rowOf,
  sectionsOf,
  seedOf,
} from './messages.ts';
import { AWAY } from './messagesAway.ts';
import { COMING, GROUPS, NOT_REPLIED, toLine } from './messagesTo.ts';

const top = (inbox: Inbox) => sectionsOf(inbox, GROUPS).top;
const words = (inbox: Inbox) =>
  inbox.draft?.body.map((one) => (one.kind === 'text' ? one.text : ''));

describe('a New message’s Cancel answered after the host moved on (ux #172989 on sc-172489)', () => {
  it('leaves the follow-up box as it was, and the cancelled New waits as its own Cancelled row', () => {
    const inbox = seedOf('newCancelledInFollowUp');

    expect(inbox.pane).toEqual({ kind: 'compose' });
    expect(inbox.draft?.thread).toBe('new');
    expect(words(inbox)).toEqual([AWAY.followUp]);
    expect(inbox.cancelled).toBe(false);
    expect(top(inbox).find((row) => row.id === 'new2')).toMatchObject({
      title: AWAY.band.subject,
      line: `${toLine(COMING, GROUPS)} · ${MW.notSentYet}`,
      when: AWAY.band.at,
      tag: { kind: 'ended', word: MW.cancelledTag },
    });
  });

  it('leaves a second New’s To, Subject and words as they were', () => {
    const inbox = seedOf('newCancelledInNew');

    expect(inbox.draft).toMatchObject({
      thread: 'new3',
      to: NOT_REPLIED,
      subject: AWAY.reply.subject,
    });
    expect(inbox.cancelled).toBe(false);
    expect(rowOf(inbox, 'new2', GROUPS).tag?.word).toBe(MW.cancelledTag);
  });

  it('answered while the host writes another New, puts nothing in that box and adds the row', () => {
    const counting: Inbox = changed(seedOf('countdown'), { kind: 'hold' });
    const elsewhere = changed(counting, {
      kind: 'compose',
      draft: { ...draftOf({ kind: 'all' }, 'write', false, 'new2'), subject: 'Coats' },
    });
    const answered = changed(elsewhere, { kind: 'cancel' });

    expect(answered.draft).toEqual(elsewhere.draft);
    expect(answered.pane).toEqual({ kind: 'compose' });
    expect(answered.cancelled).toBe(false);
    expect(answered.asides?.map((one) => [one.thread, one.cancelled != null])).toEqual([
      ['new', true],
    ]);
    expect(answered.outs).toHaveLength(0);
  });

  it('answered on the New’s own conversation, opens New with its words as before (sc-134137)', () => {
    const answered = changed(changed(seedOf('countdown'), { kind: 'hold' }), { kind: 'cancel' });

    expect(answered.pane).toEqual({ kind: 'compose' });
    expect(answered.cancelled).toBe(true);
    expect(answered.asides ?? []).toHaveLength(0);
  });

  it('opens from its row with its words and the cancelled line, and is then the lit New row', () => {
    const inbox = seedOf('newCancelledOpened');

    expect(inbox.draft).toMatchObject({ thread: 'new2', to: COMING, subject: AWAY.band.subject });
    expect(words(inbox)).toEqual([AWAY.band.text]);
    expect(inbox.cancelled).toBe(true);
    expect(litOf(inbox)).toBe('new2');
    expect(inbox.asides ?? []).toHaveLength(0);
    expect(rowOf(inbox, 'new2', GROUPS).tag).toBeNull();
  });

  it('keeps the follow-up being written in its own conversation’s box', () => {
    const back = changed(seedOf('newCancelledOpened'), { kind: 'open', id: 'new' });

    expect(back.pane).toEqual({ kind: 'compose' });
    expect(back.draft?.thread).toBe('new');
    expect(words(back)).toEqual([AWAY.followUp]);
  });

  it('sets a second New aside as its own row, with no tag, when the host opens the cancelled one', () => {
    const inbox = seedOf('newCancelledAside');
    const row = rowOf(inbox, 'new3', GROUPS);

    expect(inbox.draft?.thread).toBe('new2');
    expect(row).toMatchObject({
      title: MW.newMessage,
      line: `${toLine(NOT_REPLIED, GROUPS)} · ${MW.notSentYet}`,
      tag: null,
    });

    const again = changed(inbox, { kind: 'open', id: 'new3' });

    expect(again.draft).toMatchObject({ thread: 'new3', subject: AWAY.reply.subject });
    expect(again.cancelled).toBe(false);
    expect(again.asides?.map((one) => one.thread)).toEqual(['new2']);
  });

  it('keeps a second New whose Send is being answered waiting for its answer when the host opens the cancelled one', () => {
    const pressed: Inbox = { ...seedOf('newCancelledInNew'), asideFails: {} };
    const sending: Inbox = {
      ...pressed,
      draft: pressed.draft && { ...pressed.draft, going: 'waiting' },
    };
    const opened = changed(sending, { kind: 'open', id: 'new2' });

    expect(opened.asides?.map((one) => [one.thread, one.going])).toEqual([['new3', 'waiting']]);

    const answered = changed(opened, { kind: 'asideAnswered', thread: 'new3' });

    expect(answered.outs.map((out) => out.subject)).toEqual([
      AWAY.dinner.subject,
      AWAY.reply.subject,
    ]);
  });

  it('lists the open New first, then the Cancelled rows, then a New set aside (qa7 #178597)', () => {
    const ids = (inbox: Inbox) => top(inbox).map((row) => row.id);

    expect(ids(seedOf('newCancelledInNew')).slice(0, 2)).toEqual(['new3', 'new2']);
    expect(ids(seedOf('newCancelledAside')).slice(0, 2)).toEqual(['new2', 'new3']);
  });

  it('keeps the open New first once Send is pressed, and a New opened from its row first', () => {
    const ids = (inbox: Inbox) => top(inbox).map((row) => row.id);
    const sent = changed(seedOf('newCancelledInNew'), { kind: 'draft', draft: { step: 'check' } });
    const back = changed(seedOf('newCancelledAside'), { kind: 'open', id: 'new3' });

    expect(sent.draft?.step).toBe('check');
    expect(ids(sent).slice(0, 2)).toEqual(['new3', 'new2']);
    expect(ids(back)[0]).toBe('new3');
  });

  it('keeps two cancelled New messages as two rows, never merged, the latest sent first', () => {
    const inbox = seedOf('newCancelledTwo');
    const rows = top(inbox).filter((row) => row.tag?.word === MW.cancelledTag);

    expect(rows.map((row) => row.title)).toEqual([AWAY.reply.subject, AWAY.band.subject]);
    expect(rows.map((row) => row.line)).toEqual([
      `${toLine(NOT_REPLIED, GROUPS)} · ${MW.notSentYet}`,
      `${toLine(COMING, GROUPS)} · ${MW.notSentYet}`,
    ]);
  });

  it('keeps a New with words the host leaves for a conversation as its own untagged row (sc-173263)', () => {
    const left = changed(seedOf('newCancelledInNew'), { kind: 'open', id: 'new' });

    expect(left.pane).toEqual({ kind: 'convo', id: 'new' });
    expect(left.asides?.map((one) => one.thread)).toEqual(['new2', 'new3']);
    expect(rowOf(left, 'new3', GROUPS)).toMatchObject({
      title: MW.newMessage,
      line: `${toLine(NOT_REPLIED, GROUPS)} · ${MW.notSentYet}`,
      tag: null,
    });
  });

  it('does not keep a New with no words the host leaves', () => {
    const blank: Inbox = {
      ...seedOf('newCancelledInNew'),
      draft: draftOf({ kind: 'all' }, 'write', false, 'new3'),
    };
    const left = changed(blank, { kind: 'open', id: 'new' });

    expect(left.asides?.map((one) => one.thread)).toEqual(['new2']);
  });

  it('has New open the latest untagged waiting New, never a Cancelled row (sc-173263)', () => {
    expect(latestWaitingNew(seedOf('newCancelledTwo'))).toBeNull();

    const left = changed(seedOf('newCancelledInNew'), { kind: 'open', id: 'new' });
    const id = latestWaitingNew(left);

    expect(id).toBe('new3');

    const reopened = changed(left, { kind: 'open', id: id ?? 'new' });

    expect(reopened.draft).toMatchObject({ thread: 'new3', subject: AWAY.reply.subject });
    expect(reopened.cancelled).toBe(false);
    expect(reopened.asides?.map((one) => one.thread)).toEqual(['new2']);
  });

  it('keeps the cancelled line on a Cancelled row the host opened and then left (sc-173263)', () => {
    const opened = changed(seedOf('newCancelledInNew'), { kind: 'open', id: 'new2' });

    expect(opened.cancelled).toBe(true);

    const left = changed(opened, { kind: 'open', id: 'new' });

    expect(rowOf(left, 'new2', GROUPS)?.tag).toBeNull();
    expect(latestWaitingNew(left)).toBe('new2');

    const back = changed(left, { kind: 'open', id: 'new2' });

    expect(back.draft).toMatchObject({ thread: 'new2', subject: AWAY.band.subject });
    expect(back.cancelled).toBe(true);
  });
});
