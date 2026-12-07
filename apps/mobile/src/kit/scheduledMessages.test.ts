import { ApiError } from '@soirely/api-client';
import { countdownShows, holdCountdown } from '@soirely/domain';
import { createInstance } from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  audienceOf,
  cityTime,
  countdownEdges,
  countdownReads,
  laterAllowed,
  laterFirst,
  laterWhen,
  rowMoment,
  saveRefusalOf,
  secondsLeft,
  unsent,
  wallIn,
  zoneShortName,
} from './scheduledMessages.ts';

const refused = (status: number, problem: Record<string, unknown>) =>
  new ApiError({ type: 'about:blank', title: 'Refused', status, ...problem });

describe('a slow answer keeps the ten seconds (sc-134137)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads 10 when the countdown shows, however late the answer came, and counts from there', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T09:00:04Z') });
    const message = { id: 'm_late', sendsAt: '2026-12-01T09:00:20Z' };

    countdownShows(message);

    expect(countdownReads(message, Date.parse('2026-12-01T09:00:04Z'))).toBe(10);
    expect(countdownReads(message, Date.parse('2026-12-01T09:00:13.500Z'))).toBe(1);
  });

  it('holds while a Cancel is on its way, and carries on from the time left when it fails', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') });
    const message = { id: 'm_held', sendsAt: '2026-12-01T10:00:20Z' };
    countdownShows(message);

    holdCountdown(message, 1);
    expect(countdownReads(message, Date.parse('2026-12-01T10:00:12Z'))).toBe(1);

    holdCountdown(message, null);
    expect(countdownReads(message, Date.parse('2026-12-01T10:00:06Z'))).toBe(4);
  });
});

describe('the ten seconds (sc-3963)', () => {
  const sendsAt = '2026-12-01T09:00:10Z';
  const at = (iso: string) => Date.parse(iso);

  it('starts at 10 and counts down by the second', () => {
    expect(secondsLeft(sendsAt, at('2026-12-01T09:00:00Z'))).toBe(10);
    expect(secondsLeft(sendsAt, at('2026-12-01T09:00:00.400Z'))).toBe(10);
    expect(secondsLeft(sendsAt, at('2026-12-01T09:00:01Z'))).toBe(9);
    expect(secondsLeft(sendsAt, at('2026-12-01T09:00:09.500Z'))).toBe(1);
  });

  it('never shows 0 or more than 10, whatever the clocks say', () => {
    expect(secondsLeft(sendsAt, at('2026-12-01T09:00:12Z'))).toBe(1);
    expect(secondsLeft(sendsAt, at('2026-12-01T08:59:50Z'))).toBe(10);
  });

  it('gives a list row a moment for each second the countdown shows', () => {
    const edges = countdownEdges([sendsAt]);

    expect(edges).toHaveLength(9);
    expect(Math.min(...edges)).toBe(at('2026-12-01T09:00:01Z'));
    expect(Math.max(...edges)).toBe(at('2026-12-01T09:00:09Z'));
    for (const edge of edges)
      expect(secondsLeft(sendsAt, edge - 1)).not.toBe(secondsLeft(sendsAt, edge));
  });
});

describe('a message that has not gone', () => {
  it('is Scheduled, or ended without going', () => {
    expect(unsent('scheduled')).toBe(true);
    expect(unsent('cancelled')).toBe(true);
    expect(unsent('too_late')).toBe(true);
    expect(unsent('nobody_matched')).toBe(true);
    expect(unsent('countdown')).toBe(false);
    expect(unsent('sent')).toBe(false);
  });

  it('is dated by when it goes, not when it was written', () => {
    const written = '2026-11-30T10:00:00Z';

    expect(
      rowMoment({
        state: 'scheduled',
        sentAt: written,
        goesAt: '2026-12-05T09:00Z',
        endedAt: null,
      }),
    ).toBe('2026-12-05T09:00Z');
    expect(rowMoment({ state: 'sent', sentAt: written, goesAt: null, endedAt: null })).toBe(
      written,
    );
  });
});

describe('a refused save of a Scheduled message', () => {
  it('names the colleague whose save came first', () => {
    expect(saveRefusalOf(refused(412, { changedBy: 'Bisi Okafor' }))).toEqual({
      kind: 'changed',
      name: 'Bisi Okafor',
    });
  });

  it('says what the message became', () => {
    expect(saveRefusalOf(refused(409, { state: 'sent' }))).toEqual({ kind: 'sent' });
    expect(saveRefusalOf(refused(409, { state: 'cancelled' }))).toEqual({ kind: 'cancelled' });
    expect(saveRefusalOf(refused(409, { state: 'too_late' }))).toEqual({ kind: 'too_late' });
  });

  it('leaves any other failure to the form', () => {
    expect(saveRefusalOf(refused(422, {}))).toBeNull();
    expect(saveRefusalOf(new Error('offline'))).toBeNull();
  });
});

describe('Later', () => {
  const now = Date.parse('2026-12-01T09:20:00Z');

  it('opens at the next whole hour an hour on, or ten minutes on near the end', () => {
    expect(laterFirst('2026-12-01T23:00:00Z', now)).toBe('2026-12-01T11:00:00.000Z');
    expect(laterFirst('2026-12-01T10:30:00Z', now)).toBe('2026-12-01T09:30:00.000Z');
  });

  it('takes a time at least five minutes ahead and before the event ends', () => {
    const ends = '2026-12-01T23:00:00Z';

    expect(laterAllowed(now + 5 * 60_000, ends, now)).toBe(true);
    expect(laterAllowed(now + 4 * 60_000, ends, now)).toBe(false);
    expect(laterAllowed(Date.parse(ends), ends, now)).toBe(false);
    expect(laterAllowed(null, ends, now)).toBe(false);
  });
});

describe("Later's boxes, in the event's zone", () => {
  it('read the wall clock there, across a change of clocks', () => {
    expect(wallIn('2026-10-24T08:00:00Z', 'Europe/London')).toEqual({
      date: '2026-10-24',
      time: '09:00',
    });
    expect(wallIn('2026-10-26T09:00:00Z', 'Europe/London')).toEqual({
      date: '2026-10-26',
      time: '09:00',
    });
  });
});

describe("a Scheduled message's Preview, by who it was written to (sc-3963)", () => {
  it('reads the guests it was written to, before it has gone', () => {
    expect(audienceOf({ audience: 'chosen', conditions: null, guestIds: ['g1', 'g2'] })).toEqual({
      kind: 'chosen',
      ids: ['g1', 'g2'],
    });
  });

  it('asks for its conditions again, a group by its id', () => {
    expect(
      audienceOf({
        audience: 'conditions',
        conditions: [
          { type: 'coming' },
          { type: 'inGroup', groupId: 'gr1', group: { name: 'Family', deleted: false } },
        ],
        guestIds: [],
      }),
    ).toEqual({
      kind: 'conditions',
      conditions: [{ type: 'coming' }, { type: 'inGroup', groupId: 'gr1' }],
    });
  });

  it('reaches everyone when written to All guests', () => {
    expect(audienceOf({ audience: 'all', conditions: null, guestIds: [] })).toEqual({
      kind: 'all',
    });
  });
});

describe('the event’s city on Later and a Scheduled row (sc-120018)', () => {
  async function french() {
    const instance = createInstance();
    await instance.init({
      lng: 'fr',
      resources: { fr: { translation: fr } },
      interpolation: { escapeValue: false },
    });

    return instance.t;
  }

  it('reads the city the list gives in French, in French words', async () => {
    const t = await french();

    expect(laterWhen(t, '2026-11-05T09:00:00Z', 'Europe/Lisbon', 'Lisbonne', 'fr')).toMatch(
      / heure de Lisbonne$/u,
    );
  });

  it('elides before a vowel and a mute h, and reads « du » for a city with « Le »', async () => {
    const t = await french();

    expect(cityTime(t, 'Amsterdam', 'Europe/Amsterdam', 'fr')).toBe('heure d’Amsterdam');
    expect(cityTime(t, 'Helsinki', 'Europe/Helsinki', 'fr')).toBe('heure d’Helsinki');
    expect(cityTime(t, 'Hong Kong', 'Asia/Hong_Kong', 'fr')).toBe('heure de Hong Kong');
    expect(cityTime(t, 'Le Caire', 'Africa/Cairo', 'fr')).toBe('heure du Caire');
  });

  it('reads « de » with the article each zone takes in French (sc-124580)', async () => {
    const t = await french();

    expect(cityTime(t, 'Belize', 'America/Belize', 'fr')).toBe('heure du Belize');
    expect(cityTime(t, 'La Barbade', 'America/Barbados', 'fr')).toBe('heure de la Barbade');
    expect(cityTime(t, 'Géorgie du Sud', 'Atlantic/South_Georgia', 'fr')).toBe(
      'heure de la Géorgie du Sud',
    );
    expect(cityTime(t, 'Île de Man', 'Europe/Isle_of_Man', 'fr')).toBe('heure de l’Île de Man');
    expect(cityTime(t, 'Açores', 'Atlantic/Azores', 'fr')).toBe('heure des Açores');
    expect(cityTime(t, 'Lisbonne', 'Europe/Lisbon', 'fr')).toBe('heure de Lisbonne');
    expect(cityTime(t, 'La Réunion', 'Indian/Reunion', 'fr')).toBe('heure de La Réunion');
  });

  it('reads « de » with the article each zone takes in Portuguese (sc-122847)', async () => {
    const instance = createInstance();
    await instance.init({
      lng: 'pt',
      resources: { pt: { translation: pt } },
      interpolation: { escapeValue: false },
    });
    const t = instance.t;

    expect(cityTime(t, 'Cairo', 'Africa/Cairo', 'pt')).toBe('hora do Cairo');
    expect(cityTime(t, 'Madeira', 'Atlantic/Madeira', 'pt')).toBe('hora da Madeira');
    expect(cityTime(t, 'Canárias', 'Atlantic/Canary', 'pt')).toBe('hora das Canárias');
    expect(cityTime(t, 'Açores', 'Atlantic/Azores', 'pt')).toBe('hora dos Açores');
    expect(cityTime(t, 'Lisboa', 'Europe/Lisbon', 'pt')).toBe('hora de Lisboa');
    expect(cityTime(t, 'Mónaco', 'Europe/Monaco', 'pt')).toBe('hora do Mónaco');
    expect(cityTime(t, 'Maurícia', 'Indian/Mauritius', 'pt')).toBe('hora da Maurícia');
    expect(cityTime(t, 'Faroé', 'Atlantic/Faroe', 'pt')).toBe('hora das Faroé');
    expect(cityTime(t, 'Amesterdão', 'Europe/Amsterdam', 'pt')).toBe('hora de Amesterdão');
  });
});

describe("Later's bracket, the event zone's own offset (sc-127392)", () => {
  const december = '2026-12-15T12:00:00Z';
  const webs = (moment: string, timeZone: string, language: string) =>
    new Intl.DateTimeFormat(language, { timeZone, timeZoneName: 'short' })
      .formatToParts(new Date(moment))
      .find((part) => part.type === 'timeZoneName')?.value;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives Cairo, the Azores and Lagos their own offsets, in French as UTC', () => {
    expect(zoneShortName(december, 'Africa/Cairo', 'en')).toBe('GMT+2');
    expect(zoneShortName(december, 'Atlantic/Azores', 'en')).toBe('GMT-1');
    expect(zoneShortName(december, 'Africa/Lagos', 'en')).toBe('GMT+1');
    expect(zoneShortName(december, 'Africa/Cairo', 'pt')).toBe('GMT+2');
    expect(zoneShortName(december, 'Atlantic/Azores', 'pt')).toBe('GMT-1');
    expect(zoneShortName(december, 'Africa/Cairo', 'fr')).toBe('UTC+2');
    expect(zoneShortName(december, 'Europe/London', 'en')).toBe('GMT');
  });

  it('writes word for word what the web brackets, for every zone in every language, winter and summer', () => {
    for (const language of ['en', 'es', 'fr', 'pt']) {
      for (const moment of [december, '2026-07-15T12:00:00Z']) {
        for (const timeZone of Intl.supportedValuesOf('timeZone')) {
          expect([timeZone, zoneShortName(moment, timeZone, language)]).toEqual([
            timeZone,
            webs(moment, timeZone, language),
          ]);
        }
      }
    }
  });

  it('drops the bracket rather than write GMT for a zone that is not at UTC+0', () => {
    const Real = Intl.DateTimeFormat;
    vi.stubGlobal('Intl', {
      ...Intl,
      DateTimeFormat: function (language: string, options: Intl.DateTimeFormatOptions) {
        const real = new Real(language, {
          ...options,
          timeZone: options.timeZoneName == null ? options.timeZone : 'UTC',
        });
        return real;
      },
    });

    expect(zoneShortName(december, 'Africa/Cairo', 'en')).toBeNull();
  });

  it("names Cairo from the whole date when the engine's zone part reads GMT, as qa3's iPhone did", () => {
    const Real = Intl.DateTimeFormat;
    vi.stubGlobal('Intl', {
      ...Intl,
      DateTimeFormat: function (language: string, options: Intl.DateTimeFormatOptions) {
        const real = new Real(language, options);
        return {
          format: (at: Date) => real.format(at),
          formatToParts: (at: Date) =>
            real
              .formatToParts(at)
              .map((part) => (part.type === 'timeZoneName' ? { ...part, value: 'GMT' } : part)),
        };
      },
    });

    expect(zoneShortName(december, 'Africa/Cairo', 'en')).toBe('GMT+2');
    expect(zoneShortName(december, 'Africa/Cairo', 'fr')).toBe('UTC+2');
  });
  it("keeps London's GMT in English and Spanish and +0 elsewhere when the whole date reads +0, as qa3's iPhone did", () => {
    const Real = Intl.DateTimeFormat;
    vi.stubGlobal('Intl', {
      ...Intl,
      DateTimeFormat: function (language: string, options: Intl.DateTimeFormatOptions) {
        const real = new Real(language, options);
        if (options.timeZoneName == null) return real;
        return {
          format: (at: Date) => real.format(at).replace(/(GMT|UTC)(?:\+0)?$/u, '$1+0'),
          formatToParts: (at: Date) =>
            real.formatToParts(at).flatMap((part) =>
              part.type === 'timeZoneName'
                ? [
                    { type: 'timeZoneName', value: part.value.slice(0, 3) },
                    { type: 'literal', value: '+' },
                    { type: 'literal', value: '0' },
                  ]
                : [part],
            ),
        };
      },
    });

    expect(zoneShortName(december, 'Europe/London', 'en')).toBe('GMT');
    expect(zoneShortName(december, 'Europe/London', 'es')).toBe('GMT');
    expect(zoneShortName(december, 'Europe/London', 'pt')).toBe('GMT+0');
    expect(zoneShortName(december, 'Europe/London', 'fr')).toBe('UTC+0');
    expect(zoneShortName(december, 'Europe/Lisbon', 'en')).toBe('GMT+0');
    expect(zoneShortName(december, 'Europe/Lisbon', 'pt')).toBe('GMT+0');
    expect(zoneShortName(december, 'Europe/Lisbon', 'fr')).toBe('UTC+0');
  });
});
