import type { HostAskAgain } from '@soirely/api-client';
import type { Counts } from '@soirely/domain';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  guestRepliedLine,
  guestRepliesOf,
  guestReplyBy,
  recordOffered,
  replyByAskWords,
  replyByPreview,
  replyByRow,
  replyBySaved,
  todayIn,
} from './replyBy.ts';

const i18n = createInstance();
void i18n.init({
  lng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
});
const t = i18n.t.bind(i18n);

const LONDON = 'Europe/London';
const EVENT = {
  timeZone: LONDON,
  replyBy: '2026-10-25',
  repliesCloseAt: '2026-10-25T23:59:59+00:00',
  repliesClosedOn: null,
};
const COUNTS = {
  havent: 25,
  haventGuests: 21,
  haventCompanions: 4,
} as Counts;

describe('today in the event’s zone', () => {
  it('reads today in the event’s zone, not the reader’s', () => {
    expect(todayIn(new Date('2026-11-03T23:30:00Z'), 'Africa/Lagos')).toBe('2026-11-04');
    expect(todayIn(new Date('2026-11-03T23:30:00Z'), LONDON)).toBe('2026-11-03');
  });
});

describe('the Reply by row', () => {
  it('reads the date over when replies close, then over Replies closed', () => {
    expect(replyByRow(EVENT, 'en-GB', new Date('2026-10-20T10:00:00Z'), t)).toEqual({
      title: 'Sun, 25 Oct 2026',
      line: 'Reply by · Replies close at 23:59, Europe/London time',
    });
    expect(replyByRow(EVENT, 'en-GB', new Date('2026-10-26T10:00:00Z'), t).line).toBe(
      'Reply by · Replies closed',
    );
  });

  it('with no date, says replies stay open until the start', () => {
    const none = { ...EVENT, replyBy: null, repliesCloseAt: null };
    expect(replyByRow(none, 'en-GB', new Date(), t)).toEqual({
      title: 'Replies stay open until the event starts',
      line: 'Reply by',
    });
  });
});

describe('the Reply by part', () => {
  it('asks with Guests’ card’s own count sentence', () => {
    expect(replyByAskWords('sooner', '2026-11-03', COUNTS, 'en-GB', t)).toEqual({
      title: 'Close replies sooner, on Tue 3 Nov?',
      line: '25 haven’t replied (21 guests and 4 companions). After that day they can’t reply, unless you let them change their reply.',
      confirm: 'Close replies sooner',
    });
    expect(replyByAskWords('now', '2026-10-30', COUNTS, 'en-GB', t).title).toBe(
      'Close replies now?',
    );
  });

  it('previews the guests’ page only for a day still to come', () => {
    expect(replyByPreview('2026-11-04', '2026-11-01', 'en-GB', t)).toBe(
      'On the guests’ page: “Please answer by Wednesday 4 November. You can change your answer any time before then.”',
    );
    expect(replyByPreview('2026-10-30', '2026-11-01', 'en-GB', t)).toBeNull();
  });

  it('says one toast for the saved day, Replies are now closed for a past one, and open for none', () => {
    const now = new Date('2026-11-01T10:00:00Z');
    expect(replyBySaved('2026-11-04', LONDON, 'en-GB', now, t)).toBe(
      'Saved. Replies close on Wed 4 Nov at 23:59, Europe/London time.',
    );
    expect(replyBySaved('2026-10-30', LONDON, 'en-GB', now, t)).toBe(
      'Saved. Replies are now closed.',
    );
    expect(replyBySaved(null, LONDON, 'en-GB', now, t)).toBe(
      'Saved. Replies stay open until the event starts.',
    );
  });
});

describe('a guest’s card after Reply by', () => {
  const closed = guestRepliesOf(EVENT, new Date('2026-10-27T10:00:00Z'));

  it('offers Let them change their reply to those who manage guests, and only the day to others', () => {
    const guest = { repliesReopened: null };
    expect(guestReplyBy(guest, 'coming', closed, true, true, LONDON, 'en-GB', t)).toMatchObject({
      card: 'Replies closed on Sun, 25 Oct 2026. Record a reply opens again if you let them change their reply.',
      reopens: true,
    });
    expect(guestReplyBy(guest, 'noReply', closed, false, false, LONDON, 'en-GB', t)).toMatchObject({
      card: 'Replies closed on Sun, 25 Oct 2026.',
      reopens: false,
    });
  });

  it('gives only the day while the event is paused, and still offers Let them change their reply (sc-203670)', () => {
    const guest = { repliesReopened: null };
    const paused = (replies: typeof closed, manages: boolean) =>
      guestReplyBy(
        guest,
        'noReply',
        replies,
        manages,
        recordOffered('paused', manages),
        LONDON,
        'en-US',
        t,
      );
    const closedNow = guestRepliesOf(
      { ...EVENT, replyBy: '2026-11-04', repliesClosedOn: '2026-11-03' },
      new Date('2026-11-03T10:00:00Z'),
    );

    expect(paused(closed, true)).toMatchObject({
      card: 'Replies closed on Sun, Oct 25, 2026.',
      reopens: true,
      records: false,
    });
    expect(paused(closedNow, true).card).toBe('Replies closed on Tue, Nov 3, 2026.');
    expect(paused(closed, false)).toMatchObject({
      card: 'Replies closed on Sun, Oct 25, 2026.',
      reopens: false,
      records: false,
    });
  });

  it('keeps Record a reply away from a guest reopened while paused, until the event resumes', () => {
    const reopened = { repliesReopened: { by: 'Ada Obi', at: '2026-10-28T09:00:00Z' } };
    const after = (phase: 'paused' | 'live') =>
      guestReplyBy(
        reopened,
        'noReply',
        closed,
        true,
        recordOffered(phase, true),
        LONDON,
        'en-GB',
        t,
      );

    expect(after('paused')).toMatchObject({
      card: 'Reply reopened by Ada Obi, 28 Oct. They can answer until the event starts.',
      reopens: false,
      records: false,
    });
    expect(after('live').records).toBe(true);
  });

  it('offers Record a reply to those who manage guests, while replies are open or reopened', () => {
    const open = { replyBy: '2026-10-25', closedOn: null };
    const reopened = { repliesReopened: { by: 'Ada Obi', at: '2026-10-28T09:00:00Z' } };
    const records = (
      guest: typeof reopened | { repliesReopened: null },
      reply: 'noReply' | 'notYetInvited',
      replies: typeof closed,
      manages: boolean,
    ) => guestReplyBy(guest, reply, replies, manages, manages, LONDON, 'en-GB', t).records;

    expect(records({ repliesReopened: null }, 'noReply', open, true)).toBe(true);
    expect(records({ repliesReopened: null }, 'noReply', open, false)).toBe(false);
    expect(records({ repliesReopened: null }, 'notYetInvited', open, true)).toBe(false);
    expect(records({ repliesReopened: null }, 'noReply', closed, true)).toBe(false);
    expect(records(reopened, 'noReply', closed, true)).toBe(true);
  });

  it('says who reopened them, and leaves a guest not yet invited alone', () => {
    const reopened = { repliesReopened: { by: 'Ada Obi', at: '2026-10-28T09:00:00Z' } };
    expect(guestReplyBy(reopened, 'noReply', closed, true, true, LONDON, 'en-GB', t)).toMatchObject(
      {
        card: 'Reply reopened by Ada Obi, 28 Oct. They can answer until the event starts.',
        reopens: false,
      },
    );
    expect(
      guestReplyBy(
        { repliesReopened: null },
        'notYetInvited',
        closed,
        true,
        true,
        LONDON,
        'en-GB',
        t,
      ).card,
    ).toBeNull();
  });

  it('reads a Not sure yet reply with the day it was asked to decide by', () => {
    const open = guestRepliesOf(EVENT, new Date('2026-10-20T10:00:00Z'));
    expect(
      guestReplyBy({ repliesReopened: null }, 'maybe', open, true, true, LONDON, 'en-GB', t),
    ).toEqual({
      card: null,
      reopens: false,
      records: true,
      reply: 'Not sure yet · asked to decide by Sun 25 Oct',
      asked: 'asked to decide by Sun 25 Oct',
    });
    expect(
      guestReplyBy({ repliesReopened: null }, 'coming', open, true, true, LONDON, 'en-GB', t).reply,
    ).toBeNull();
  });

  it('reads when a Not sure yet guest will be, or was, asked again in place of Reply by (sc-1363)', () => {
    const open = guestRepliesOf(EVENT, new Date('2026-10-20T10:00:00Z'));
    const of = (askAgain: HostAskAgain | null) =>
      guestReplyBy(
        { repliesReopened: null, askAgain },
        'maybe',
        open,
        true,
        true,
        LONDON,
        'en-GB',
        t,
      );

    expect(of({ kind: 'will', on: '2026-10-22' })).toMatchObject({
      reply: 'Not sure yet · will be asked again Thu 22 Oct',
      asked: 'will be asked again Thu 22 Oct',
    });
    expect(of({ kind: 'asked', on: '2026-10-16' }).reply).toBe(
      'Not sure yet · asked again Fri 16 Oct',
    );
    expect(of({ kind: 'wont' }).reply).toBe('Not sure yet · won’t be asked again');
    expect(of(null).reply).toBe('Not sure yet · asked to decide by Sun 25 Oct');
  });
});

describe('the cover card’s line once a guest has replied', () => {
  const asked = 'Not coming · asked to decide by Sun 25 Oct';
  const line = (replyRecorded: { by: string; how: 'other' } | null, ask: string | null) =>
    guestRepliedLine(
      { repliedAt: '2026-11-05T10:00:00Z', replyRecorded },
      'Not coming',
      ask,
      LONDON,
      'en-GB',
      t,
    );

  it('names who recorded a reply, and how they were told, even with a Reply by asked', () => {
    expect(line({ by: 'Kemi Bankole', how: 'other' }, asked)).toBe(
      'Not coming · recorded by Kemi Bankole, another way, 5 Nov',
    );
    expect(line({ by: 'Kemi Bankole', how: 'other' }, null)).toBe(
      'Not coming · recorded by Kemi Bankole, another way, 5 Nov',
    );
  });

  it('reads a guest’s own reply as replied, and names no recorder', () => {
    expect(line(null, null)).toBe('Not coming · replied 5 Nov');
    expect(line(null, asked)).toBe(asked);
  });

  it('names the email link a reply came from (sc-1291)', () => {
    expect(
      guestRepliedLine(
        { repliedAt: '2026-11-05T10:00:00Z', replyRecorded: null, fromEmailLink: true },
        'Not coming',
        null,
        LONDON,
        'en-GB',
        t,
      ),
    ).toBe('Not coming · replied 5 Nov · from the email link');
  });

  it('has no line before any reply', () => {
    expect(guestRepliedLine({ repliedAt: null }, 'No reply', null, LONDON, 'en-GB', t)).toBeNull();
  });
});
