import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getFixedT, init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import pt from '../../i18n/locales/pt.json';

import { sampleEvent } from '../events/EventsSample.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  changeAudienceOf,
  channelsWords,
  checkOf,
  composerFollowOf,
  followChip,
  reduce,
  sectionsOf,
  startOf,
} from './MessagesModel.ts';
import { EVENT } from './MessagesSample.ts';
import { receiptWordsOf } from './Reach.ts';
import { W, say } from './MessagesWords.ts';
import { tellChange } from './TellChange.ts';
import {
  NOTE_SENT,
  RUN,
  TELL_KINDS,
  askedHint,
  changeCardOf,
  changeTitle,
  dayStillToCome,
  eventBehind,
  changeFollowOf,
  changeLineOf,
  fieldEvents,
  figuresArrive,
  heldWords,
  longerWords,
  messageLines,
  sentLines,
  pressSend,
  quietWords,
  runOf,
  sendingWords,
  sheetOf,
  tellTitle,
  waitLinesOf,
} from './TellKinds.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const wedding = sampleEvent('evt-wed-4');
if (wedding == null) throw new Error('The sample has the wedding.');

const sheet = (state: (typeof TELL_KINDS)[number]) => {
  const fields = fieldEvents(state, wedding);

  return sheetOf(state, fields == null ? null : tellChange(fields.told, fields.now, 'en-US'));
};

describe('sc-4330: the change row names who it went to, by kind (pm on #178572)', () => {
  it('says each kind’s audience, one guest by name, and a mixed send as each change’s', () => {
    const to = (state: (typeof TELL_KINDS)[number]) => changeAudienceOf(sheet(state)).to;

    expect(to('tellPause')).toBe('To invited guests, except those not coming');
    expect(to('tellEndNow')).toBe('To invited guests, except those not coming');
    expect(to('tellCallOff')).toBe('To all guests');
    expect(to('tellResume')).toBe('To everyone told about the pause');
    expect(to('tellTables')).toBe('To coming guests who have a table');
    expect(to('tellMenu')).toBe('To guests who need to choose again');
    expect(to('tellMenuOne')).toBe('To Lucía Ortega');
    expect(to('tellLink')).toBe('To Kwame Mensah');
    expect(to('tellMixed')).toBe('To the guests affected by each change');
  });

  it('leads the row in Messages with it', () => {
    const m = startOf('changeRow', false);
    expect(m.changeRow?.to).toBe('To invited guests, except those not coming');
  });
});

describe('sc-4330: the opened change takes the guest’s subject (ux on #179093)', () => {
  it('titles a call-off, an early end and a new link as their email did', () => {
    expect(startOf('changeSentCallOff', false).changeRow?.subject).toBe(
      say.calledOffSubject(EVENT),
    );
    expect(startOf('changeSentEndNow', false).changeRow?.subject).toBe(say.endedSubject(EVENT));
    expect(startOf('changeSentLink', false).changeRow?.subject).toBe(say.linkSubject(EVENT));
    expect(startOf('changeSent', false).changeRow?.subject).toBeUndefined();
  });

  it('draws the opened card with that subject, a note only when one was sent, and the gone receipt (#7198)', () => {
    const card = (state: Parameters<typeof startOf>[0]) => changeCardOf(startOf(state, false));

    expect(card('changeSentCallOff')).toEqual({
      title: say.calledOffSubject(EVENT),
      note: NOTE_SENT,
      gone: false,
    });
    expect(card('changeSent')).toEqual({
      title: say.changedSubject(EVENT),
      note: NOTE_SENT,
      gone: false,
    });
    expect(card('changeSentLink')).toEqual({
      title: say.linkSubject(EVENT),
      note: null,
      gone: false,
    });
    expect(card('changeSentGone')).toEqual({
      title: say.linkSubject(EVENT),
      note: null,
      gone: true,
    });
    expect(receiptWordsOf(1, 1, null, card('changeSentGone').gone)).toBe(
      'No recipients remain on the guest list',
    );
  });

  it("builds the conversation's change card from those words", () => {
    const source = readFileSync(join(import.meta.dirname, 'Conversation.tsx'), 'utf8');
    const change = source.slice(source.indexOf('const card = changeCardOf(m);'));
    const stream = change.slice(0, change.indexOf('{mark.line}'));

    expect(change.indexOf('const card = changeCardOf(m);')).toBe(0);
    expect(stream).toContain('title={card.title}');
    expect(stream).toMatch(/card\.note == null \? null : \(\s*<HostBubble\s+text=\{card\.note\}/u);
    expect(stream).toContain('gone={card.gone}');
    expect(stream).not.toMatch(/NOTE_SENT|changedSubject/u);
  });

  it('says a one-guest change whose guest has gone is to a guest no longer on the guest list (#179094, #179314)', () => {
    const row = startOf('changeSentGone', false).changeRow;

    expect(row?.to).toBe('To a guest no longer on the guest list');
    expect(row?.gone).toBe(true);
  });
});

describe('sc-179346: the gone receipt follow-up on the narrowest phone (#182466)', () => {
  it('says To once, beside the audience alone, and is off once nobody is left', () => {
    expect(changeFollowOf(startOf('changeSentGone', false))).toEqual({
      to: 'A guest no longer on the guest list',
      toWord: 'To',
      follow: 0,
    });
    expect(changeFollowOf(startOf('changeSentGonePt', false))).toEqual({
      to: 'Uma pessoa que já não está na lista de convidados',
      toWord: 'Para',
      follow: 0,
    });
    expect(changeFollowOf(startOf('changeSentLink', false))?.follow).toBe(1);
  });
});

describe('the opened change’s follow-up names its own guests (qa’s #198210)', () => {
  it('puts the change’s audience and count in the chip, To beside it, and says the same guests under it', () => {
    expect(changeFollowOf(startOf('changeSent', false))).toEqual({
      to: 'Invited guests, except those not coming\u00a0·\u00a0130',
      toWord: 'To',
      follow: 130,
    });
    expect(changeFollowOf(startOf('changeDone', false))).toEqual({
      to: 'Guests who need to choose again\u00a0·\u00a06',
      toWord: 'To',
      follow: 6,
    });
    expect(changeFollowOf(startOf('changeSentCallOff', false))?.to).toMatch(
      /^All guests\u00a0·\u00a0\d/u,
    );
  });

  it('drops the count and its separator once nobody it reached is left, keeping the audience (pm on #198276)', () => {
    const sent = startOf('changeSent', false);
    const row = sent.changeRow;

    expect(row == null ? null : changeFollowOf({ changeRow: { ...row, of: 0 } })).toEqual({
      to: 'Invited guests, except those not coming',
      toWord: 'To',
      follow: 0,
    });
  });

  it.each([
    ['changeSentLink', 'Kwame Mensah\u00a0·\u00a01', 1],
    ['changeSent', 'Invited guests, except those not coming\u00a0·\u00a0130', 130],
    ['changeDone', 'Guests who need to choose again\u00a0·\u00a06', 6],
  ] as const)(
    'counts %s’s follow-up as its chip in the check, its Send and the next follow-up (lead on #7940)',
    (state, chip, count) => {
      const opened = reduce(startOf(state, false), { type: 'followUp', base: 'change' });
      const draft = opened.draft;
      if (draft == null) throw new Error('Write a follow-up opens a draft.');
      const check = checkOf(draft);
      const sent = { ...draft, step: 'sent' as const };

      expect(followChip(draft)).toBe(chip);
      expect(check.count).toBe(count);
      expect(check.cantTell).toBeLessThanOrEqual(count);
      expect(check.told.every((one) => one.count <= count)).toBe(true);
      expect(say.sendTo(check.count)).toBe(say.sendTo(count));
      expect(followChip(sent)).toBe(chip);
      expect(composerFollowOf(sent)).toBe(count);
    },
  );

  it('keeps that chip once Write a follow-up opens the composer, never All guests', () => {
    const opened = reduce(startOf('changeSent', false), { type: 'followUp', base: 'change' });

    expect(opened.draft == null ? null : followChip(opened.draft)).toBe(
      'Invited guests, except those not coming\u00a0·\u00a0130',
    );
  });

  it('leaves the count out of the header once the one guest has gone, and keeps it otherwise (#7337)', () => {
    const channels = channelsWords(['email', 'sms', 'wa'], 'en-US');
    const gone = startOf('changeSentGone', false).changeRow ?? { of: -1 };
    const link = startOf('changeSentLink', false).changeRow ?? { of: -1 };

    expect(gone.of).toBe(1);
    expect(changeLineOf(gone, channels)).toBe('Email, SMS and WhatsApp');
    expect(changeLineOf(link, channels)).toBe(
      `${say.guestsCount(link.of)} · Email, SMS and WhatsApp`,
    );
  });

  it("builds the opened change's header line from changeLineOf", () => {
    const source = readFileSync(join(import.meta.dirname, 'Conversation.tsx'), 'utf8');
    const change = source.slice(source.indexOf("if (key === 'change') {"));
    const head = change.slice(0, change.indexOf('stream:'));

    expect(head).toContain('changeLineOf(row, many(talk.locale, m.changeRow?.channels))');
    expect(head).not.toContain('say.guestsCount');
  });

  it('names only the channels the Send recorded, and no told by with none (pm, 17 Dec)', () => {
    expect(startOf('changeSentEmail', false).changeRow).toMatchObject({
      of: 2,
      channels: ['email'],
    });
    expect(startOf('changeSentSms', false).changeRow?.channels).toEqual(['sms']);
    expect(startOf('changeSentNoChannels', false).changeRow?.channels).toEqual([]);
    expect(startOf('changeSent', false).changeRow?.channels).toBeUndefined();
  });

  it('keeps the To wording on the row the follow-up hangs from', () => {
    expect(startOf('changeSentGone', false).changeRow?.to).toBe(W.changeToGone);
    expect(startOf('changeSentGonePt', false).changeRow?.to).toBe(pt.tellGuests.toGone);
  });
});

describe('sc-4330: tell guests about a change', () => {
  it('every kind is a state with its board', () => {
    const states = MESSAGES_BOARDS.map((board) => board.state);
    expect(states).toEqual(expect.arrayContaining([...TELL_KINDS]));
  });

  it('the title waits for the figures, then counts or names', () => {
    const change = sheet('figuresLoading');
    expect(tellTitle(change, runOf('figuresLoading'))).toBe('Tell guests?');
    expect(tellTitle(change, runOf('figuresFailed'))).toBe('Tell guests?');
    expect(tellTitle(change, RUN)).toBe('Tell 130 guests?');
    expect(tellTitle(sheet('tellLink'), RUN)).toBe('Tell Kwame Mensah?');
    expect(tellTitle(sheet('tellMenuOne'), RUN)).toBe('Tell Lucía Ortega?');
  });

  it('Send pressed while the figures load sends nothing, and says so once they show', () => {
    const pressed = pressSend(runOf('figuresLoading'));
    expect(pressed.kind).toBe('run');
    if (pressed.kind !== 'run') return;
    const shown = figuresArrive(pressed.run);
    expect(shown.figures).toBe('shown');
    expect(shown.line).toEqual({ words: W.pressedEarly, alert: false });
    expect(pressSend(shown)).toEqual({ kind: 'close', told: 'sent' });
  });

  it('Send after the figures failed loads them again, sending nothing', () => {
    const pressed = pressSend(runOf('figuresFailed'));
    expect(pressed).toEqual({
      kind: 'run',
      run: expect.objectContaining({ figures: 'loading', line: null }),
    });
  });

  it('a failed Send keeps the sheet and the note, with an alert line', () => {
    for (const state of [
      'sendOffline',
      'sendUnconfirmed',
      'sendRefusedRole',
      'sendRefused',
    ] as const) {
      const run = runOf(state);
      expect(run.line?.alert).toBe(true);
      expect(run.note).toBe('Dinner is still at 20:00.');
    }
    expect(runOf('sendRefusedEvent').line?.words).toBe(
      'Nothing was sent. This event is a draft. Make it live to write to your guests.',
    );
    expect(runOf('sendRefusedFinished').line?.words).toContain('more than 30 days ago');
    expect(runOf('sendRefusedDeleted').line?.words).toBe(
      'Nothing was sent. This event is not available.',
    );
  });

  it('a refusal stays refused; Send again after offline or a moment sends', () => {
    expect(pressSend(runOf('sendRefusedRole'))).toEqual({
      kind: 'run',
      run: expect.objectContaining({ tries: 1 }),
    });
    expect(pressSend(runOf('sendOffline'))).toEqual({ kind: 'close', told: 'sent' });
    expect(pressSend(runOf('sendUnconfirmed'))).toEqual({ kind: 'close', told: 'allTold' });
  });

  it('each kind carries the story’s words', () => {
    expect(sheet('tellVenueGone').lines).toEqual([
      'The venue is to be confirmed (was The Ashcombe Rooms).',
    ]);
    expect(sheet('tellVenueGone').what).toEqual([W.venueTbc]);
    expect(sheet('tellDates').what).toEqual([W.newDate]);
    expect(sheet('tellCallOff').who).toBe(W.everyoneInvited);
    expect(sheet('tellLink').who).toBeNull();
    expect(sheet('tellTables').tables).toBe(true);
    const mixed = sheet('tellMixed');
    expect(mixed.parts?.map((part) => part.item)).toEqual([W.newDate, W.newVenue]);
    expect(mixed.who).toBeNull();
  });

  it('asks Coming guests about a moved date, and about nothing else (sc-219127)', () => {
    expect(messageLines(sheet('tellAsked'))).toEqual([
      'The dates are now Friday, Nov 13 to Sunday, Nov 15 (was Thursday, Nov 5 to Saturday, Nov 7).',
      W.stillCome,
    ]);
    expect(askedHint(sheet('tellAsked'))).toBe(`${W.askedDates} ${W.askedInTexts}`);
    expect(askedHint(sheet('tellDateTime'))).toBe(`${W.askedDate} ${W.askedInTexts}`);
    expect(askedHint(sheet('tellAskedNoTexts'))).toBe(W.askedDates);
    expect(messageLines(sheet('tellMerged'))).not.toContain(W.stillCome);
    expect(askedHint(sheet('tellMerged'))).toBeNull();
    const [dates, venue] = sheet('tellMixed').parts ?? [];
    expect(dates == null ? [] : messageLines(dates)).toContain(W.stillCome);
    expect(venue == null ? [] : messageLines(venue)).not.toContain(W.stillCome);
  });

  it('keeps the question in the change Send leaves in Messages (sc-219127)', () => {
    expect(sentLines(sheet('tellAsked'))).toEqual(messageLines(sheet('tellAsked')));
    expect(sentLines(sheet('tellAsked'))).toContain(W.stillCome);
    expect(sentLines(sheet('tellMerged'))).not.toContain(W.stillCome);
    expect(sentLines(sheet('tellMixed'))).toEqual([
      expect.stringMatching(/^The dates are now /u),
      W.stillCome,
      expect.stringMatching(/^The venue is now /u),
    ]);
  });

  it('says what the question adds only when it makes a text longer (sc-219127)', () => {
    expect(longerWords(sheet('tellAsked'))).toBeNull();
    expect(longerWords(sheet('tellAskedNoTexts'))).toBeNull();
    expect(longerWords(sheet('tellAskedOneLonger'))).toBe(
      'The date question makes 1 text use more parts. The total includes 1 extra credit for this.',
    );
    expect(longerWords(sheet('tellAskedLonger'))).toBe(
      'The date question makes 22 texts use more parts. The total includes 22 extra credits for this.',
    );
    expect(`${say.longerTexts(1)} ${say.longerCredits(2)}`).toBe(
      'The date question makes 1 text use more parts. The total includes 2 extra credits for this.',
    );
  });

  it('gives each change for different guests its own count, the totals each guest once (sc-183315)', () => {
    const parts = (state: (typeof TELL_KINDS)[number]) =>
      sheet(state).parts?.map((part) => [part.item, ...part.lines, part.who]);

    expect(parts('tellMixed')).toEqual([
      [
        W.newDate,
        'The dates are now Friday, Nov 6 to Sunday, Nov 8 (was Thursday, Nov 5 to Saturday, Nov 7).',
        '2 guests affected',
      ],
      [W.newVenue, expect.stringContaining('Larkspur Hall'), '3 guests affected'],
    ]);
    expect(parts('tellMixedOne')?.map((part) => part.at(-1))).toEqual([
      '1 guest affected',
      '3 guests affected',
    ]);
    expect(tellTitle(sheet('tellMixed'), RUN)).toBe('Tell 3 guests?');
    expect(sheet('tellMixed').figures).toMatchObject({ email: 3, sms: 1, wa: 1, credits: 6 });
  });

  it('the credits line names only the paid channels the audience gets (sc-171830)', () => {
    const credits = (state: (typeof TELL_KINDS)[number]) => {
      const figures = sheet(state).figures;
      if (figures?.credits == null) throw new Error(`${state} has a cost.`);
      return say.tellCredits(figures.credits, figures.sms > 0, figures.wa > 0);
    };
    expect(credits('tellLink')).toBe('WhatsApp messages use 5 credits.');
    expect(credits('tellMenuOne')).toBe('WhatsApp messages use 4 credits.');
    expect(credits('tellCallOff')).toBe('Texts and WhatsApp messages use 48 credits.');
    expect(say.tellCredits(43, true, false)).toBe('Texts use 43 credits.');
  });

  it('the top-up line names the same paid channels as the credits line (sc-171830)', () => {
    const held = (state: (typeof TELL_KINDS)[number]) => heldWords(sheet(state), t);
    expect(held('tellHeld')).toBe(
      '14 texts and WhatsApp messages will wait until you top up. Every email still goes.',
    );
    expect(held('tellHeldWhatsApp')).toBe(
      '2 WhatsApp messages will wait until you top up. Every email still goes.',
    );
    expect(sheet('tellHeldWhatsApp').figures?.sms).toBe(0);
    expect(held('tellHeldWhatsAppNoEmail')).toBe('2 WhatsApp messages will wait until you top up.');
    expect(sheet('tellHeldWhatsAppNoEmail').figures?.email).toBe(0);
    expect(heldWords({ ...sheet('tellHeldWhatsAppNoEmail'), held: 1 }, t)).toBe(
      '1 WhatsApp message will wait until you top up.',
    );
  });

  it('an SMS-only hold reads one clock line, with and without email (#182411)', () => {
    const held = (state: (typeof TELL_KINDS)[number]) => heldWords(sheet(state), t);
    expect(held('tellHeldTexts')).toBe(
      '10 texts will wait until you top up. Every email still goes.',
    );
    expect(heldWords({ ...sheet('tellHeldTexts'), held: 1 }, t)).toBe(
      '1 text will wait until you top up. Every email still goes.',
    );
    expect(held('tellHeldTextsNoEmail')).toBe('1 text will wait until you top up.');
    expect(heldWords({ ...sheet('tellHeldTextsNoEmail'), held: 3 }, t)).toBe(
      '3 texts will wait until you top up.',
    );
    expect(sheet('tellHeldTexts').figures?.wa).toBe(0);
    expect(sheet('tellHeldTextsNoEmail').figures?.email).toBe(0);
  });

  it.each([
    ['tellHeld', 'bothHeld'],
    ['tellHeldWhatsApp', 'whatsAppHeld'],
    ['tellHeldWhatsAppNoEmail', 'whatsAppHeldNoEmail'],
  ] as const)('reads the production family for %s', (state, key) => {
    expect(heldWords(sheet(state), getFixedT('cimode'))).toBe(`tellGuests.${key}`);
  });

  it('shows no top-up line when nothing is held (sc-175678, #175887)', () => {
    expect(heldWords({ ...sheet('tellHeldWhatsAppNoEmail'), held: 0 }, t)).toBeNull();
    expect(heldWords({ ...sheet('tellHeld'), held: 0 }, t)).toBeNull();
    expect(heldWords(sheet('tellHeldWhatsAppNoEmail'), t)).toBe(
      '2 WhatsApp messages will wait until you top up.',
    );
  });

  it('the quiet-hours line names the same paid channels as the credits line (sc-171830)', () => {
    expect(quietWords(sheet('tellQuiet'))).toBe(
      'Texts and WhatsApp messages to 3 people wait until 09:00, their time.',
    );
    expect(quietWords(sheet('tellLink'))).toBeNull();
  });

  it('too few credits in quiet hours draws the held line above the quiet-hours line (#197263)', () => {
    expect(waitLinesOf(sheet('tellHeldQuiet'), t)).toEqual([
      { words: heldWords(sheet('tellHeld'), t), ink: 'attention' },
      { words: quietWords(sheet('tellQuiet')), ink: 'secondary' },
    ]);
    expect(waitLinesOf(sheet('tellQuiet'), t).map((line) => line.ink)).toEqual(['secondary']);
    expect(waitLinesOf(sheet('tellHeld'), t).map((line) => line.ink)).toEqual(['attention']);

    const overlay = readFileSync(join(import.meta.dirname, 'MessagesOverlays.tsx'), 'utf8');
    expect(overlay.match(/<WaitLine\b/gu)).toHaveLength(1);
    expect(overlay).toMatch(/waitLinesOf\(change, t\)\.map\(\(line\) => \(\s*<WaitLine\b/u);
  });

  it('Send says who it is sending to', () => {
    expect(sendingWords(sheet('tellSeeWho'))).toBe('Sending to 130 guests.');
    expect(sendingWords(sheet('tellCallOff'))).toBe('Sending to 142 guests.');
  });

  it('the row is named for the change, Needs you until everyone is reached', () => {
    expect(changeTitle([W.newStartTime])).toBe('Change · New start time');
    expect(changeTitle([W.newStartTime, W.newVenue])).toBe('Change · 2 changes');
    const needs = sectionsOf(startOf('changeRow', false));
    expect(needs.needs[0]).toEqual({ kind: 'many', key: 'change' });
    const done = sectionsOf(startOf('changeDone', false));
    expect(done.done[0]).toEqual({ kind: 'many', key: 'change' });
    expect(done.needs).not.toContainEqual({ kind: 'many', key: 'change' });
  });

  it('Not now leaves the banner; Send leaves the row', () => {
    const open = startOf('tellSeeWho', false);
    expect(open.telling).toBe(true);
    expect(reduce(open, { type: 'notNow' }).untold).toBe(true);
    const sent = reduce(open, { type: 'tellSent' });
    expect(sent.untold).toBe(false);
    expect(sent.changeRow).not.toBeNull();
  });

  it('Pause leaves the page Paused, Call off leaves it over', () => {
    const now = new Date('2026-11-03T09:41:00Z');
    expect(eventBehind('tellPause', wedding, now).status).toBe('paused');
    expect(eventBehind('tellCallOff', wedding, now).status).toBe('ended');
  });

  it('End now offers Tell guests only while a later day of the event was still to come', () => {
    expect(dayStillToCome(wedding, new Date('2026-11-05T22:00:00Z'))).toBe(true);
    expect(dayStillToCome(wedding, new Date('2026-11-07T12:00:00Z'))).toBe(false);
    expect(
      dayStillToCome(
        { ...wedding, endsAt: '2026-11-06T00:00:00Z' },
        new Date('2026-11-05T22:00:00Z'),
      ),
    ).toBe(false);
  });
});
