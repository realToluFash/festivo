import type { StaffEntry, StaffTextCheck, StaffTextResult } from '@soirely/api-client';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { acts, offersMarkSent, offersReplace } from './staffRoster.ts';
import {
  briefingCheckLines,
  checkLines,
  offersText,
  owedCount,
  owedText,
  resultLine,
  resultLines,
  rowLinkWord,
  showsStopped,
  skipLines,
  textNote,
} from './staffText.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const entry = (over: Partial<StaffEntry> = {}): StaffEntry => ({
  id: 'st_1',
  fullName: 'Ada Obi',
  mobile: '+2348031110004',
  email: null,
  job: { id: 'job_1', name: 'Waiter' },
  station: null,
  stations: [],
  stationRemoved: null,
  leads: false,
  floorLead: false,
  shifts: [],
  link: 'none',
  linkBy: null,
  linkAt: null,
  linkText: null,
  linkVia: null,
  linkTextNotDeliveredAt: null,
  linkTextNotDeliveredReason: null,
  textsStopped: false,
  briefing: 'none',
  briefingCopy: null,
  contactsErased: false,
  notice: null,
  inApp: false,
  noticeReach: 'none',
  ...over,
});

const check = (over: Partial<StaffTextCheck> = {}): StaffTextCheck => ({
  people: 1,
  noMobile: 0,
  stopped: 0,
  messages: 1,
  credits: { used: 62, after: 1438 },
  waitForCredits: 0,
  quiet: null,
  unpriced: 0,
  rates: null,
  ...over,
});

const result = (over: Partial<StaffTextResult> = {}): StaffTextResult => ({
  sending: 0,
  held: 0,
  waits: 0,
  until: null,
  noMobile: 0,
  stopped: 0,
  ...over,
});

describe('Text the link (sc-77904)', () => {
  it('shows only with staff.manage, as Share link and Copy link do', () => {
    expect(offersText(entry(), true, false)).toBe(true);
    expect(offersText(entry(), false, false)).toBe(false);
    expect(acts(entry(), false)).toBe(false);
  });

  it('is gone with no number, after the erasure, while the share sheet’s question is open', () => {
    expect(offersText(entry({ mobile: null, link: 'no_mobile' }), true, false)).toBe(false);
    expect(offersText(entry({ contactsErased: true, link: 'erased' }), true, false)).toBe(false);
    expect(offersText(entry({ link: 'shared' }), true, true)).toBe(false);
  });

  it('is gone while a text is sending, held or waiting, and Stopped texts takes its place', () => {
    for (const state of ['sending', 'held', 'waits'] as const)
      expect(offersText(entry({ linkText: { state, until: null } }), true, false)).toBe(false);
    const stopped = entry({ textsStopped: true });
    expect(offersText(stopped, true, false)).toBe(false);
    expect(showsStopped(stopped, true)).toBe(true);
    expect(showsStopped(stopped, false)).toBe(false);
  });

  it('comes back after a text was not delivered', () => {
    expect(
      offersText(entry({ linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00' }), true, false),
    ).toBe(true);
  });

  it('leaves Copy, Share, Mark as sent and Replace link as they were', () => {
    const copied = entry({
      link: 'copied',
      linkText: { state: 'held', until: null },
    });
    expect(acts(copied, true)).toBe(true);
    expect(offersMarkSent(copied, true, false)).toBe(true);
    expect(offersReplace(copied, true)).toBe(true);
    expect(offersReplace(entry(), true)).toBe(false);
  });
});

describe('Text links to {n}', () => {
  it('counts No link yet, Copied and Shared with a number, texts not stopped and no text waiting', () => {
    const staff = [
      entry({ id: 'a' }),
      entry({ id: 'b', link: 'copied' }),
      entry({ id: 'c', link: 'shared' }),
      entry({ id: 'd', link: 'sent' }),
      entry({ id: 'e', link: 'opened' }),
      entry({ id: 'f', mobile: null, link: 'no_mobile' }),
      entry({ id: 'g', textsStopped: true }),
      entry({ id: 'h', linkText: { state: 'waits', until: '09:00' } }),
      entry({ id: 'i', contactsErased: true, link: 'erased' }),
    ];

    expect(staff.filter(owedText).map((one) => one.id)).toEqual(['a', 'b', 'c']);
    expect(owedCount(staff)).toBe(3);
    expect(t('staffText.bulk', { count: 3 })).toBe('Text links to 3');
  });

  it('reads the line for the next step once nobody is owed one', () => {
    expect(owedCount([entry({ link: 'sent' })])).toBe(0);
    expect(owedCount([entry({ linkTextNotDeliveredReason: 'no_country_price' })])).toBe(0);
    expect(t('staffText.allSent')).toBe('Everyone with a mobile number has been sent a link.');
  });
});

describe('the lines a text adds', () => {
  it('reads each row’s sub-line after its link word', () => {
    const word = 'No link yet';
    expect(
      rowLinkWord(t, word, entry({ linkText: { state: 'sending', until: null } }), 'en-GB'),
    ).toBe('No link yet · Sending text…');
    expect(rowLinkWord(t, word, entry({ linkText: { state: 'held', until: null } }), 'en-GB')).toBe(
      'No link yet · Text held: no credits',
    );
    expect(
      rowLinkWord(t, word, entry({ linkText: { state: 'waits', until: '09:00' } }), 'en-GB'),
    ).toBe('No link yet · Text waits until 09:00, their time');
    expect(
      rowLinkWord(t, word, entry({ linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00' }), 'en-GB'),
    ).toBe('No link yet · Text not delivered · 19:12');
    expect(
      rowLinkWord(
        t,
        word,
        entry({
          linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
          linkTextNotDeliveredReason: 'no_country_price',
        }),
        'en-GB',
      ),
    ).toBe('No link yet · Not delivered: texts cannot be sent to this country.');
    expect(rowLinkWord(t, word, entry({ textsStopped: true }), 'en-GB')).toBe(
      'No link yet · Stopped texts',
    );
    expect(rowLinkWord(t, word, entry(), 'en-GB')).toBe('No link yet');
  });

  it('says nothing of a text without a number or after the erasure', () => {
    expect(textNote(t, entry({ mobile: null, textsStopped: true }), 'en-GB')).toBeNull();
    expect(
      rowLinkWord(
        t,
        'Contact details removed after the event',
        entry({ contactsErased: true, textsStopped: true }),
        'en-GB',
      ),
    ).toBe('Contact details removed after the event');
  });

  it('puts the link screen’s note by kind, for its mark', () => {
    expect(textNote(t, entry({ linkText: { state: 'sending', until: null } }), 'en-GB')?.kind).toBe(
      'sending',
    );
    expect(
      textNote(t, entry({ linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00' }), 'en-GB')?.kind,
    ).toBe('notDelivered');
  });
});

describe('the check before sending (sc-3931)', () => {
  const words = (lines: { words: string }[]) => lines.map((line) => line.words);

  it('says what one text uses and the balance after', () => {
    expect(words(checkLines(t, check(), true))).toEqual([
      'This text uses 62 credits. Credits after sending: 1,438.',
    ]);
    expect(t('staffText.checkOne', { name: 'Ada Obi' })).toBe('Text the link to Ada Obi?');
  });

  it('says what waits for credits and drops the balance after', () => {
    expect(
      words(checkLines(t, check({ credits: { used: 0, after: 0 }, waitForCredits: 1 }), true)),
    ).toEqual(['1 SMS message will wait for credits.']);
    expect(
      words(
        checkLines(
          t,
          check({ people: 5, credits: { used: 124, after: 26 }, waitForCredits: 3 }),
          false,
        ),
      ),
    ).toEqual(['Texts use 124 credits.', '3 SMS messages will wait for credits.']);
  });

  it('gives the many their texts and balance on two lines, and the night’s wait last', () => {
    const lines = checkLines(
      t,
      check({
        people: 5,
        credits: { used: 310, after: 1190 },
        quiet: { people: 5, until: '09:00' },
      }),
      false,
    );
    expect(lines.map((line) => line.kind)).toEqual(['uses', 'after', 'quiet']);
    expect(words(lines)).toEqual([
      'Texts use 310 credits.',
      'Credits after sending: 1,190.',
      'Texts to 5 people wait until 09:00, their time.',
    ]);
    expect(t('staffText.checkMany', { count: 5 })).toBe('Text links to 5 people?');
    expect(t('staffText.checkMany', { count: 1 })).toBe('Text links to 1 person?');
  });

  it('counts the stopped numbers for the links, and never for the briefing (sc-95657)', () => {
    const skipped = check({ people: 4, noMobile: 1, stopped: 2 });
    expect(skipLines(t, skipped, true)).toEqual([
      '1 has no mobile number.',
      '2 have stopped texts.',
    ]);
    expect(skipLines(t, skipped, false)).toEqual(['1 has no mobile number.']);
    expect(skipLines(t, check({ people: 4, stopped: 2 }), false)).toEqual([]);
  });

  it('gives the briefing its SMS line for the texts that go, the total and the balance after, even when credits fall short (sc-95657)', () => {
    const short = briefingCheckLines(
      t,
      check({ people: 4, messages: 3, credits: { used: 126, after: 4 }, waitForCredits: 1 }),
    );
    expect(short.map((line) => line.words)).toEqual([
      '3 SMS messages · 126 credits',
      'In total · 126 credits',
      'Credits after sending: 4.',
      '1 SMS message will wait for credits.',
    ]);
    const quiet = briefingCheckLines(
      t,
      check({
        people: 2,
        messages: 2,
        credits: { used: 124, after: 1376 },
        quiet: { people: 2, until: '09:00' },
      }),
    );
    expect(quiet.map((line) => line.kind)).toEqual(['sms', 'total', 'after', 'quiet']);
    expect(
      briefingCheckLines(
        t,
        check({ messages: 0, credits: { used: 0, after: 0 }, waitForCredits: 1 }),
      ).map((line) => line.kind),
    ).toEqual(['total', 'after', 'waits']);
  });

  it('says the one quiet text waits until the morning', () => {
    expect(words(checkLines(t, check({ quiet: { people: 1, until: '09:00' } }), true)).at(-1)).toBe(
      'The text to 1 person waits until 09:00, their time.',
    );
  });
});

describe('the result', () => {
  it('says each count only above 0, each with its full stop', () => {
    expect(resultLines(t, result({ sending: 5, noMobile: 1 }))).toEqual([
      'Sending to 5 people.',
      '1 has no mobile number.',
    ]);
    expect(
      resultLines(t, result({ sending: 2, noMobile: 1, stopped: 2, held: 3, waits: 0 })),
    ).toEqual([
      'Sending to 2 people.',
      '1 has no mobile number.',
      '2 have stopped texts.',
      '3 held: no credits.',
    ]);
    expect(resultLines(t, result({ noMobile: 2, waits: 5, until: '09:00' }))).toEqual([
      '2 have no mobile number.',
      '5 wait until 09:00, their time.',
    ]);
    expect(resultLines(t, result({ sending: 1, stopped: 1, waits: 1, until: '09:00' }))).toEqual([
      'Sending to 1 person.',
      '1 has stopped texts.',
      '1 waits until 09:00, their time.',
    ]);
  });

  it('names the one person, or says their row’s line with a full stop', () => {
    expect(resultLine(t, result({ sending: 1 }), entry({ fullName: 'Ada Obi' }), 'en-GB')).toBe(
      'Sending the link to Ada Obi.',
    );
    expect(resultLine(t, result({ held: 1 }), entry({ fullName: 'Ada Obi' }), 'en-GB')).toBe(
      'Text held: no credits.',
    );
    expect(
      resultLine(t, result({ waits: 1, until: '09:00' }), entry({ fullName: 'Ada Obi' }), 'en-GB'),
    ).toBe('Text waits until 09:00, their time.');
  });

  it('never says it is sending when nothing went: the row’s line, or nothing (sc-148721)', () => {
    const none = result();
    expect(
      resultLine(
        t,
        none,
        entry({
          linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
          linkTextNotDeliveredReason: 'no_country_price',
        }),
        'en-GB',
      ),
    ).toBe('Not delivered: texts cannot be sent to this country.');
    expect(resultLine(t, none, entry(), 'en-GB')).toBeNull();
  });
});
