import { describe, expect, it } from 'vitest';

import { LANGUAGES } from '../writeToGuests/writeWords.ts';
import {
  type ReplyByEvent,
  closeQuestion,
  fieldDay,
  hintLine,
  quoteLine,
  savedLine,
  savedNotice,
  startDayOf,
  todayOf,
} from './replyByLines.ts';
import { STORY_WORDS, type Speech, speechIn } from './replyByWords.ts';

const NB = '\u00a0';
const EVENT: ReplyByEvent = {
  named: 'Adaeze & Tunde’s wedding · Thu 5 Nov',
  startsAt: '2026-11-05T18:00:00Z',
  zone: 'Europe/London',
  saved: '2026-11-04',
  noReply: { guests: 21, companions: 0 },
  now: '2026-10-24T08:41:00Z',
};
const inEach = <Said>(say: (speech: Speech) => Said) => LANGUAGES.map((one) => say(speechIn(one)));

describe('Reply by’s words (sc-190515, sc-190521)', () => {
  it('has every string in all four languages', () => {
    for (const language of LANGUAGES)
      expect(Object.keys(STORY_WORDS[language]).sort()).toEqual(Object.keys(STORY_WORDS.en).sort());
  });

  it('says the saved day in full, with the time and the event’s own city', () => {
    expect(inEach((speech) => savedLine(speech, '2026-11-04', EVENT))).toEqual([
      'Saved. Replies close on Wednesday 4 November at 23:59, London time.',
      'Se ha guardado. El plazo termina el miércoles, 4 de noviembre a las 23:59, hora de Londres.',
      'Enregistré. Les réponses seront closes le mercredi 4 novembre à 23:59, heure de Londres.',
      'Guardado. Fim do prazo: quarta-feira, 4 de novembro, às 23:59, hora de Londres.',
    ]);
    const en = speechIn('en');
    expect(savedLine(en, '2026-10-23', EVENT)).toBe('Saved. Replies are now closed.');
    expect(savedLine(en, null, EVENT)).toBe('Saved. Replies stay open until the event starts.');
  });

  it('asks before replies close sooner, and names what would be kept', () => {
    expect(inEach((speech) => closeQuestion(speech, 'sooner', '2026-11-01', EVENT))).toEqual([
      {
        title: 'Close replies sooner?',
        line: '21 haven’t replied. Replies close on Sunday 1 November at 23:59 (London).',
        reopen: [
          'If you can manage guests, choose ',
          'Let them change their reply',
          ' in a guest’s details to reopen replies for them, even if they have never replied.',
        ],
        keep: 'Keep Wednesday 4 November',
        confirm: 'Close replies sooner',
      },
      expect.objectContaining({
        title: '¿Adelantar el plazo?',
        keep: 'Mantener el miércoles, 4 de noviembre',
        confirm: 'Adelantar el plazo',
      }),
      expect.objectContaining({
        title: `Avancer la clôture des réponses${NB}?`,
        keep: 'Garder le mercredi 4 novembre',
        confirm: 'Avancer la clôture',
      }),
      expect.objectContaining({
        title: 'Antecipar o prazo?',
        keep: 'Manter: quarta-feira, 4 de novembro',
        confirm: 'Antecipar o prazo',
      }),
    ]);
  });

  it('keeps nothing by name where no date was saved', () => {
    const asked = closeQuestion(speechIn('en'), 'now', '2026-10-23', {
      ...EVENT,
      saved: null,
      noReply: { guests: 21, companions: 4 },
    });

    expect(asked.line).toBe(
      '25 haven’t replied (21 guests and 4 companions). Replies close as soon as you confirm.',
    );
    expect([asked.title, asked.keep, asked.confirm]).toEqual([
      'Close replies now?',
      'Keep editing',
      'Close replies now',
    ]);
  });

  it.each(LANGUAGES)('says every line in words in %s, never a key', (language) => {
    const speech = speechIn(language);
    const said = [
      fieldDay(speech, '2026-11-04'),
      hintLine(speech, EVENT.zone),
      quoteLine(speech, '2026-11-04'),
      ...(['now', 'sooner'] as const).flatMap((ask) => {
        const { reopen, ...rest } = closeQuestion(speech, ask, '2026-11-01', EVENT);

        return [...Object.values(rest), ...reopen];
      }),
    ];

    for (const line of said) {
      expect(line).not.toBe('');
      expect(line).not.toMatch(/\{\{|\||undefined|\b(replyBy|replying|eventEdit|guestList)\./u);
    }
  });

  it('quotes the guests’ page with each language’s own marks', () => {
    expect(
      inEach((speech) => quoteLine(speech, '2026-11-04').replace(/[^“”«»\u00a0]/gu, '')),
    ).toEqual(['“”', '«»', `«${NB}${NB}»`, '«»']);
  });
});

describe('the saved line as a notice in the page', () => {
  it('has its first sentence as the title and the rest under it, in every language', () => {
    const notices = inEach((speech) => savedNotice(savedLine(speech, '2026-11-04', EVENT)));

    expect(notices.map(({ title }) => title)).toEqual([
      'Saved',
      'Se ha guardado',
      'Enregistré',
      'Guardado',
    ]);
    for (const { line } of notices) expect(line).toMatch(/^\p{Lu}.*23:59.*\.$/u);
  });
});

describe('the days it goes by', () => {
  it('are the event’s own, whatever the phone’s zone', () => {
    const auckland = {
      ...EVENT,
      zone: 'Pacific/Auckland',
      startsAt: '2026-11-04T12:30:00Z',
      now: '2026-10-24T12:30:00Z',
    };

    expect([todayOf(auckland), startDayOf(auckland)]).toEqual(['2026-10-25', '2026-11-05']);
    const lisbon = { ...auckland, zone: 'Europe/Lisbon' };
    expect([todayOf(lisbon), startDayOf(lisbon)]).toEqual(['2026-10-24', '2026-11-04']);
  });
});
