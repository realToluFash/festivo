import { describe, expect, it } from 'vitest';

import { firstAndLastDay } from './calendar.ts';
import {
  type MessageSegment,
  fillMessage,
  greetAsLength,
  greetingOf,
  hasTypedBraces,
  messageSegments,
  messageWire,
  tokenDate,
  tokenValues,
  tokensInOrder,
} from './messageTokens.ts';

const SENT = new Date('2026-11-21T13:20:00Z');
const ZONE = 'Africa/Lagos';
const ONE_DAY = { firstDay: '2026-11-14', lastDay: '2026-11-14', timeZone: ZONE };
const DAYS = { firstDay: '2026-11-13', lastDay: '2026-11-15', timeZone: ZONE };
const NEXT_YEAR = { firstDay: '2027-11-13', lastDay: '2027-11-13', timeZone: ZONE };

const segments: MessageSegment[] = [
  { kind: 'text', text: 'Dear ' },
  { kind: 'token', token: 'greeting' },
  { kind: 'text', text: ', {event} is on ' },
  { kind: 'token', token: 'date' },
  { kind: 'text', text: '.' },
];

describe('the message as it travels (sc-3960)', () => {
  it('keeps tokens apart from typed braces, both ways', () => {
    const wire = messageWire(segments);

    expect(wire).toBe('Dear greeting, {event} is on date.');
    expect(messageSegments(wire)).toEqual(segments);
  });

  it('takes a stray mark out of typed text, and reads a mark that names no token as nothing', () => {
    expect(messageWire([{ kind: 'text', text: 'abc' }])).toBe('abc');
    expect(messageSegments('Hi table and  you')).toEqual([
      { kind: 'text', text: 'Hi  and  you' },
    ]);
  });

  it('names each token once, where it first stands', () => {
    expect(tokensInOrder(messageSegments('event greeting event'))).toEqual([
      'event',
      'greeting',
    ]);
    expect(tokensInOrder(messageSegments('No tokens here.'))).toEqual([]);
  });

  it('sees braces typed as text, and not an inserted token', () => {
    expect(hasTypedBraces(segments)).toBe(true);
    expect(hasTypedBraces([{ kind: 'token', token: 'greeting' }])).toBe(false);
  });
});

describe('{greeting}', () => {
  it('is their Greet as, or their full name when they have none or only spaces', () => {
    expect(greetingOf({ fullName: 'Bisi Adewale', greetAs: 'Auntie Bisi' })).toBe('Auntie Bisi');
    expect(greetingOf({ fullName: 'Bisi Adewale', greetAs: null })).toBe('Bisi Adewale');
    expect(greetingOf({ fullName: 'Bisi Adewale', greetAs: '   ' })).toBe('Bisi Adewale');
  });

  it('counts Greet as after trimming, an accented letter once', () => {
    expect(greetAsLength('  Auntie Bisi  ')).toBe(11);
    expect(greetAsLength('é'.repeat(60))).toBe(60);
    expect(greetAsLength(`e${'́'}`.repeat(61))).toBe(61);
  });
});

describe('{date}, in the guest’s language', () => {
  it.each([
    [
      'en',
      'Saturday, Nov 14',
      'Friday, Nov 13\u2009–\u2009Sunday, Nov 15',
      'Saturday, Nov 13, 2027',
    ],
    [
      'es',
      'sábado, 14 nov',
      'viernes, 13 nov\u2009–\u2009domingo, 15 nov',
      'sábado, 13 de nov de 2027',
    ],
    ['fr', 'samedi 14 nov.', 'vendredi 13\u2009–\u2009dimanche 15 nov.', 'samedi 13 nov. 2027'],
    [
      'pt',
      'sábado, 14 de nov.',
      'sexta-feira, 13 de nov.\u2009–\u2009domingo, 15 de nov.',
      'sábado, 13 de nov. de 2027',
    ],
  ])('in %s: one day, several days, and another year', (locale, one, several, another) => {
    expect(tokenDate(ONE_DAY, locale, SENT)).toBe(one);
    expect(tokenDate(DAYS, locale, SENT)).toBe(several);
    expect(tokenDate(NEXT_YEAR, locale, SENT)).toBe(another);
  });

  const london = (endsAt: string | null) => {
    const event = { startsAt: '2027-06-12T16:00:00+01:00', endsAt, timeZone: 'Europe/London' };

    return { ...firstAndLastDay(event), timeZone: event.timeZone };
  };
  const JUNE = new Date('2027-05-01T10:00:00Z');

  it.each([
    ['en', 'Saturday, Jun 12\u2009–\u2009Sunday, Jun 13', 'Saturday, Jun 12'],
    ['es', 'sábado, 12 jun\u2009–\u2009domingo, 13 jun', 'sábado, 12 jun'],
    ['fr', 'samedi 12\u2009–\u2009dimanche 13 juin', 'samedi 12 juin'],
    ['pt', 'sábado, 12 de jun.\u2009–\u2009domingo, 13 de jun.', 'sábado, 12 de jun.'],
  ])(
    'counts an end at midnight through the day before, in %s (sc-220073)',
    (locale, range, one) => {
      expect(tokenDate(london('2027-06-14T00:00:00+01:00'), locale, JUNE)).toBe(range);
      expect(tokenDate(london('2027-06-13T00:00:00+01:00'), locale, JUNE)).toBe(one);
      expect(tokenDate(london(null), locale, JUNE)).toBe(one);
    },
  );

  it('counts the new day from a minute past midnight', () => {
    expect(tokenDate(london('2027-06-14T00:01:00+01:00'), 'en', JUNE)).toBe(
      'Saturday, Jun 12\u2009–\u2009Monday, Jun 14',
    );
  });
});

describe('the message filled in for one guest', () => {
  const event = { name: 'Amara & Tobi’s wedding', hosts: ['Funmi', 'Tayo', 'Kemi'] };

  it.each([
    ['en', 'Funmi, Tayo and Kemi'],
    ['es', 'Funmi, Tayo y Kemi'],
    ['fr', 'Funmi, Tayo et Kemi'],
    ['pt', 'Funmi, Tayo e Kemi'],
  ])('fills every token in %s, and leaves typed braces as typed', (locale, hosts) => {
    const values = tokenValues(
      { fullName: 'Bisi Adewale', greetAs: null },
      event,
      ONE_DAY,
      locale,
      SENT,
    );

    expect(values.hosts).toBe(hosts);
    expect(values.event).toBe('Amara & Tobi’s wedding');
    expect(fillMessage(segments, values)).toBe(
      `Dear Bisi Adewale, {event} is on ${tokenDate(ONE_DAY, locale, SENT)}.`,
    );
  });

  it('gives markup in a name back as text, for the page to escape', () => {
    const values = tokenValues(
      { fullName: 'X', greetAs: '<b>Bisi</b>' },
      event,
      ONE_DAY,
      'en',
      SENT,
    );

    expect(fillMessage([{ kind: 'token', token: 'greeting' }], values)).toBe('<b>Bisi</b>');
  });

  it('sends a message with no tokens exactly as written', () => {
    const typed = 'Dinner at seven.\n\nCome hungry!';
    const values = tokenValues({ fullName: 'X' }, event, ONE_DAY, 'en', SENT);

    expect(fillMessage(messageSegments(messageWire([{ kind: 'text', text: typed }])), values)).toBe(
      typed,
    );
  });
});
