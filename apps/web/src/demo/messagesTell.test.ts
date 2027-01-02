import { t } from 'i18next';
import { describe, expect, it } from 'vitest';

import { sampleEvent } from './events.ts';
import { GROUPS } from './messagesTo.ts';
import {
  MW,
  NEW_PLACE,
  STARTS_LATER,
  type Told,
  changeAudienceOf,
  changed,
  keepInbox,
  toldOf,
  keptInbox,
  resetInbox,
  rowsInOrder,
  sectionsOf,
  seedOf,
} from './messages.ts';
import {
  READY,
  STANDARD,
  byName,
  changeFor,
  creditsWords,
  dayStillToCome,
  failed,
  figuresArrive,
  guestsAffected,
  heldWords,
  keepSent,
  longerWords,
  mergeUntold,
  pageEvent,
  pressSend,
  quietWords,
  sheetOf,
  tellSeedOf,
  titleOf,
  toldOfKind,
  withoutTold,
} from './messagesTell.ts';
import { type TellState, TELL_STATES } from './messagesTellStates.ts';

describe('Tell guests, every kind (sc-4330)', () => {
  it('writes the fields as one message in the copy’s order, with no headings', () => {
    const sheet = sheetOf([NEW_PLACE, STARTS_LATER]);

    expect(sheet.parts).toBeNull();
    expect(sheet.lines).toEqual([
      'The start time is now 17:30 (was 18:00).',
      'The venue is now Rosewood London (was The Landmark).',
    ]);
    expect(sheet.hints).toContain('The email adds the new address, with Open in maps.');
    expect(titleOf(sheet.figures)).toBe('Tell 130 guests?');
  });

  it('counts the texts that use more parts apart from their extra credits (sc-219127)', () => {
    const words = (texts: number, credits: number) =>
      longerWords({ ...STANDARD, longer: { texts, credits } });

    expect(longerWords(STANDARD)).toBeNull();
    expect(words(1, 1)).toBe(
      'The date question makes 1 text use more parts. The total includes 1 extra credit for this.',
    );
    expect(words(22, 22)).toBe(
      'The date question makes 22 texts use more parts. The total includes 22 extra credits for this.',
    );
    expect(words(1, 2)).toBe(
      'The date question makes 1 text use more parts. The total includes 2 extra credits for this.',
    );
  });

  it('asks about one date or several, as the message says it, and keeps the question once sent (sc-219127)', () => {
    const said = (state: TellState) => {
      const seed = tellSeedOf(state);
      const changes = seed?.changes ?? [];
      const sheet = sheetOf(changes, seed?.figures);

      return { sheet, sent: changeFor(changes, sheet.figures, '', 'change').change?.lines };
    };
    const oneDay = said('tellDateTime');
    const several = said('tellAsked');

    expect(oneDay.sheet.lines[0]).toMatch(/^The date is now /u);
    expect(oneDay.sheet.hints[0]).toBe(`${MW.askedDate} ${MW.askedInTexts}`);
    expect(several.sheet.lines[0]).toMatch(/^The dates are now /u);
    expect(several.sheet.hints[0]).toBe(`${MW.askedDates} ${MW.askedInTexts}`);
    for (const { sheet, sent } of [oneDay, several]) {
      expect(sheet.lines.at(-1)).toBe(MW.stillCome);
      expect(sent).toEqual(sheet.lines);
    }

    const [dates, venue] = said('tellMixed').sent ?? [];
    expect(dates).toMatch(/^The dates are now .+\. Can you still come\?$/u);
    expect(venue).not.toContain(MW.stillCome);
    expect(said('tellPause').sent).not.toContain(MW.stillCome);
  });

  it('gives each kind its own who, figures and title', () => {
    const callOff = sheetOf([toldOfKind('callOff')]);
    const menu = sheetOf([toldOfKind('menu')]);
    const link = sheetOf([toldOfKind('link')]);

    expect(callOff.who).toBe('Everyone invited.');
    expect(titleOf(callOff.figures)).toBe('Tell 142 guests?');
    expect(callOff.figures.unreachable).toHaveLength(9);
    expect(menu.figures.credits).toBe(0);
    expect(menu.figures.unreachable).toEqual([]);
    expect(link.who).toBeNull();
    expect(titleOf(link.figures)).toBe('Tell Kwame Mensah?');
    expect(sheetOf([toldOfKind('resume')]).who).toBe('Everyone who was told it was paused.');
    expect(sheetOf([toldOfKind('tables')]).hints).toContain(
      'Each guest’s own table is added under your message.',
    );
  });

  it('names only the paid channels the audience gets in the credits line (sc-171830)', () => {
    expect(creditsWords(sheetOf([toldOfKind('link')]).figures)).toBe(
      'WhatsApp messages use 5 credits.',
    );
    const menuOne = tellSeedOf('tellMenuOne')?.figures;

    expect(menuOne && creditsWords(menuOne)).toBe('WhatsApp messages use 4 credits.');
    expect(creditsWords(sheetOf([toldOfKind('callOff')]).figures)).toBe(
      'Texts and WhatsApp messages use 48 credits.',
    );
    const noWhatsApp = STANDARD.pills.filter((pill) => pill.channel !== 'whatsApp');

    expect(creditsWords({ ...STANDARD, pills: noWhatsApp })).toBe('Texts use 43 credits.');
  });

  it('names the same paid channels in the quiet-hours line (sc-171830)', () => {
    const quiet = tellSeedOf('tellQuiet')?.figures;

    expect(quiet && quietWords(quiet)).toBe(
      'Texts and WhatsApp messages to 3 people wait until 09:00, their time.',
    );
    expect(quietWords(STANDARD)).toBeNull();
  });

  it('names the same paid channels in the top-up line (sc-171830)', () => {
    const both = tellSeedOf('tellHeld')?.figures;
    const whatsApp = tellSeedOf('tellHeldWhatsApp')?.figures;

    expect(both && heldWords(both, t)).toBe(
      '14 texts and WhatsApp messages will wait until you top up. Every email still goes.',
    );
    expect(whatsApp && heldWords(whatsApp, t)).toBe(
      '2 WhatsApp messages will wait until you top up. Every email still goes.',
    );
    expect(whatsApp && creditsWords(whatsApp)).toBe('WhatsApp messages use 10 credits.');
    expect(heldWords(STANDARD, t)).toBeNull();
  });

  it('says every email still goes only when email is in the audience (sc-171830, #175688)', () => {
    const noEmail = tellSeedOf('tellHeldWhatsAppNoEmail')?.figures;

    expect(noEmail && heldWords(noEmail, t)).toBe(
      '2 WhatsApp messages will wait until you top up.',
    );
    expect(noEmail?.pills.map((pill) => pill.channel)).toEqual(['whatsApp']);
    expect(heldWords({ ...STANDARD, pills: [{ channel: 'sms', count: 1 }], held: 1 }, t)).toBe(
      '1 text will wait until you top up.',
    );
  });

  it('reads an SMS-only hold as one line, with and without email (#182411)', () => {
    const texts = tellSeedOf('tellHeldTexts')?.figures;
    const noEmail = tellSeedOf('tellHeldTextsNoEmail')?.figures;

    expect(texts && heldWords(texts, t)).toBe(
      '10 texts will wait until you top up. Every email still goes.',
    );
    expect(texts && heldWords({ ...texts, held: 1 }, t)).toBe(
      '1 text will wait until you top up. Every email still goes.',
    );
    expect(noEmail && heldWords(noEmail, t)).toBe('1 text will wait until you top up.');
    expect(noEmail && heldWords({ ...noEmail, held: 3 }, t)).toBe(
      '3 texts will wait until you top up.',
    );
    expect(texts && creditsWords(texts)).toBe('Texts use 30 credits.');
  });

  it('shows no top-up line when nothing is held (sc-175678, #175887)', () => {
    const noEmail = tellSeedOf('tellHeldWhatsAppNoEmail')?.figures;
    const withEmail = tellSeedOf('tellHeldWhatsApp')?.figures;

    expect(noEmail && heldWords({ ...noEmail, held: 0 }, t)).toBeNull();
    expect(withEmail && heldWords({ ...withEmail, held: 0 }, t)).toBeNull();
  });

  it('puts changes for different kinds each under its item, with its own count', () => {
    const sheet = sheetOf([NEW_PLACE, toldOfKind('tables')]);

    expect(sheet.who).toBeNull();
    expect(sheet.parts?.map((part) => [part.heading, guestsAffected(part.guests)])).toEqual([
      ['New venue', '130 guests affected'],
      ['Tables shared', '96 guests affected'],
    ]);
    expect(sheet.figures.count).toBe(130);
  });

  it('lists who cannot be reached in alphabetical order', () => {
    const names = byName(sheetOf([toldOfKind('callOff')]).figures.unreachable).map(
      (one) => one.name,
    );

    expect(names).toEqual([...names].sort((one, two) => one.localeCompare(two)));
    expect(byName(sheetOf([STARTS_LATER]).figures.unreachable).map((one) => one.name)).toEqual([
      'Joaquín Ruiz',
      'Sophie Laurent',
    ]);
  });

  it('sends nothing while the figures load, then says it was not sent yet', () => {
    const early = pressSend({ ...READY, figures: 'loading' });

    expect(early.result).toBe('none');
    expect(figuresArrive(early.flow).line).toBe('early');
    expect(pressSend(figuresArrive(early.flow)).result).toBe('sent');
  });

  it('loads the figures again when they failed, sending nothing', () => {
    const again = pressSend({ ...READY, figures: 'failed', line: 'figuresFailed' });

    expect(again.result).toBe('none');
    expect(again.flow.figures).toBe('loading');
    expect(again.flow.line).toBeNull();
  });

  it('sends again after no connection, finds an unconfirmed send already told, and refuses a refusal again', () => {
    expect(pressSend(failed('offline')).result).toBe('sent');
    expect(pressSend(failed('refused')).result).toBe('sent');
    expect(pressSend(failed('unconfirmed')).result).toBe('allTold');

    const refused = pressSend(failed('role'));

    expect(refused.result).toBe('none');
    expect(refused.flow.line).toBe('role');
  });

  it('keeps one banner: fields answer for each other, a resume answers for the pause', () => {
    expect(mergeUntold([STARTS_LATER], [STARTS_LATER, NEW_PLACE]).map((one) => one.item)).toEqual([
      'New start time',
      'New venue',
    ]);
    expect(withoutTold([STARTS_LATER, toldOfKind('pause')], [toldOfKind('resume')])).toEqual([
      STARTS_LATER,
    ]);
    expect(withoutTold([STARTS_LATER, toldOfKind('tables')], [NEW_PLACE])).toEqual([
      toldOfKind('tables'),
    ]);
  });

  it('opens End now’s sheet only while a later day is still to come', () => {
    const wedding = sampleEvent('evt-wed-4');

    if (wedding == null) throw new Error('no sample wedding');

    expect(dayStillToCome(wedding, new Date('2026-11-06T16:10:00Z'))).toBe(true);
    expect(dayStillToCome(wedding, new Date('2026-11-07T10:00:00Z'))).toBe(false);
    expect(
      dayStillToCome(
        { ...wedding, endsAt: '2026-11-07T00:00:00Z' },
        new Date('2026-11-06T16:10:00Z'),
      ),
    ).toBe(false);
  });

  it('seeds every state that opens a sheet with its changes', () => {
    const keys = TELL_STATES.map((one) => one.key);

    expect(keys).toHaveLength(58);
    expect(tellSeedOf('tellHeld')?.figures?.held).toBe(14);
    expect(tellSeedOf('sendOffline')?.note).toBe('Dinner is still at 20:00.');
    expect(tellSeedOf('untoldEvent')?.changes).toBeNull();
  });

  it('words the field states as a live save does, from what guests were told', () => {
    const lines = (state: TellState) => tellSeedOf(state)?.changes?.map((told) => told.line);

    expect(lines('tellDates')).toEqual([
      'The dates are now Thu, Nov 5 – Sun, Nov 8 (was Thu, Nov 5 – Sat, Nov 7).',
    ]);
    expect(lines('tellDateTime')).toEqual([
      'The date is now Fri, Nov 6 (was Thu, Nov 5 – Sat, Nov 7).',
      'The start time is now 17:00 (was 18:00).',
    ]);
    expect(lines('tellVenueAdded')).toEqual(['The venue is now Rosewood London.']);
    expect(lines('tellVenueGone')).toEqual(['The venue is to be confirmed (was The Landmark).']);
    expect(lines('tellAddress')).toEqual([
      'The venue is now 222 Marylebone Road, London NW1 6JQ (was 22 Marylebone Road, London NW1 6JQ).',
    ]);
    expect(lines('tellAddressAdded')).toEqual([
      'The Landmark is at 222 Marylebone Road, London NW1 6JQ.',
    ]);
  });

  it('puts a change at the head of Needs you while anyone is unreached, and in Done once all are', () => {
    const row = rowsInOrder(sectionsOf(seedOf('changeRow'), GROUPS))[0];

    expect(row).toMatchObject({
      title: 'Change · New start time',
      line: 'To invited guests, except those not coming · Folake Adeyemi · told by Email and SMS · Reached 128 of 130',
      when: '09:41',
      tag: { word: 'Not reached · 2' },
    });
    expect(sectionsOf(seedOf('changeMerged'), GROUPS).needs[0]?.title).toBe('Change · 2 changes');

    const done = sectionsOf(seedOf('changeDone'), GROUPS).done[0];

    expect(done).toMatchObject({
      title: 'Change · Menu choices to make again',
      line: 'To guests who need to choose again · Folake Adeyemi · told by Email · Reached 6 of 6',
    });
    expect(
      sectionsOf(changed(seedOf('changeRow'), { kind: 'open', id: 'change' }), GROUPS).needs[0]?.id,
    ).toBe('change');
  });

  it.each([
    ['changeSentEmail', ' · told by Email · Reached 2 of 2'],
    ['changeSentSms', ' · told by SMS · Reached 2 of 2'],
    ['changeSentNoChannels', ' · Reached 128 of 130'],
  ] as const)('names only the channels %s recorded on its row (pm, 17 Dec)', (state, tail) => {
    const row = rowsInOrder(sectionsOf(seedOf(state), GROUPS)).find((one) => one.id === 'change');

    expect(row?.line).toBe(`To invited guests, except those not coming · Folake Adeyemi${tail}`);
  });
});

describe('a mixed notice counts the guests each change is for (sc-183315)', () => {
  const partsOf = (state: TellState) => {
    const sheet = sheetOf(tellSeedOf(state)?.changes ?? []);

    return {
      title: titleOf(sheet.figures),
      who: sheet.who,
      parts: sheet.parts?.map((part) => [part.heading, guestsAffected(part.guests)]),
    };
  };

  it('says 2 guests under the days and 3 under the venue, the title counting each guest once', () => {
    expect(partsOf('tellMixed')).toEqual({
      title: 'Tell 3 guests?',
      who: null,
      parts: [
        ['New date', '2 guests affected'],
        ['New venue', '3 guests affected'],
      ],
    });
  });

  it('says 1 guest where a change is for one person', () => {
    expect(partsOf('tellMixedOne').parts).toEqual([
      ['New date', '1 guest affected'],
      ['New venue', '3 guests affected'],
    ]);
  });

  it('keeps one audience for changes to the same guests, and a named guest by name', () => {
    expect(partsOf('tellMerged')).toMatchObject({
      who: 'Invited guests, except those not coming.',
      parts: undefined,
    });
    expect(titleOf(tellSeedOf('tellMenuOne')?.figures ?? null)).toBe('Tell Lucía Ortega?');
  });

  it('words the days as a save on the page behind would', () => {
    const base = sampleEvent('evt-wed-4');
    if (base == null) throw new Error('The sample has the wedding.');

    expect(toldOf(base, pageEvent('mixed', base)).map((told) => told.line)).toEqual(
      (tellSeedOf('tellMixed')?.changes ?? []).map((told) => told.line),
    );
  });

  it('keeps each change’s count on the receipt Send leaves, and none for one audience', () => {
    const mixed = tellSeedOf('tellMixed')?.changes ?? [];
    const figures = sheetOf(mixed).figures;

    expect(changeFor(mixed, figures, '', 'change').change?.audiences).toEqual([2, 3]);
    expect(
      changeFor([STARTS_LATER, NEW_PLACE], STANDARD, '', 'change').change?.audiences,
    ).toBeUndefined();
    expect(changeAudienceOf([...mixed]).to).toBe('To the guests affected by each change');
  });

  it('seeds the opened receipts, one with a count missing', () => {
    expect(seedOf('changeMixed').outs[0]?.change).toMatchObject({ count: 3, audiences: [2, 3] });
    expect(seedOf('changeMixedPartial').outs[0]?.change?.audiences).toEqual([null, 3]);
    expect(guestsAffected(null)).toBe('Audience count unavailable');
    expect(
      rowsInOrder(sectionsOf(seedOf('changeMixed'), GROUPS)).find((row) => row.id === 'change')
        ?.title,
    ).toBe('Change · 2 changes');
  });
});

describe('the change row names who it went to, by kind (sc-4330, pm on #178572)', () => {
  it('says each kind’s audience, one guest by name, and a mixed send as each change’s', () => {
    const to = (...changes: Told[]) => changeAudienceOf(changes).to;

    expect(to(STARTS_LATER, NEW_PLACE)).toBe('To invited guests, except those not coming');
    expect(to(toldOfKind('pause'))).toBe('To invited guests, except those not coming');
    expect(to(toldOfKind('endNow'))).toBe('To invited guests, except those not coming');
    expect(to(toldOfKind('callOff'))).toBe('To all guests');
    expect(to(toldOfKind('resume'))).toBe('To everyone told about the pause');
    expect(to(toldOfKind('tables'))).toBe('To coming guests who have a table');
    expect(to(toldOfKind('menu'))).toBe('To guests who need to choose again');
    expect(to(toldOfKind('link', 'Kwame Mensah'))).toBe('To Kwame Mensah');
    expect(to(toldOfKind('link', 'Kwame Mensah'), toldOfKind('link', 'Kwame Mensah'))).toBe(
      'To Kwame Mensah',
    );
    expect(to(toldOfKind('link', 'Kwame Mensah'), toldOfKind('link', 'Ada Obi'))).toBe(
      'To the guests affected by each change',
    );
    expect(to(STARTS_LATER, toldOfKind('menu'))).toBe('To the guests affected by each change');
    expect(to(STARTS_LATER, toldOfKind('callOff'))).not.toMatch(/chosen/u);
  });
});

describe('Send that finds every change told (sc-4330)', () => {
  it('takes the told changes off the banner and leaves no new row', () => {
    resetInbox();
    const was = seedOf(null);
    keepInbox({ ...was, untold: [STARTS_LATER, toldOfKind('tables')] });

    keepSent([STARTS_LATER], { allTold: true, note: '', figures: STANDARD });

    expect(keptInbox().untold).toEqual([toldOfKind('tables')]);
    expect(keptInbox().outs).toEqual(was.outs);
    resetInbox();
  });
});
