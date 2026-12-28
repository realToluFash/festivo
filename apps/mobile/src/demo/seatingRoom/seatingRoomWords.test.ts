import { ROOM_MAXIMUM_CM, ROOM_MINIMUM_CM, guestOf, waitingParties } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { PRESETS, readRoom } from './seatingRoomRules.ts';
import { WEDDING, WITH_ROW_AND_SEAT, guestId, table } from './seatingRoomSample.ts';
import {
  LANGUAGES,
  STORY_WORDS,
  asideWords,
  chairList,
  chairPlace,
  foundSaid,
  presetSize,
  promptFor,
  retryLabel,
  sizesIn,
  speechIn,
  story,
  tied,
  tableNamed,
} from './seatingRoomWords.ts';

const PLURAL = /_(?:one|many|other)$/u;
const bare = (key: string) => key.replace(PLURAL, '');
const wordsAt = (key: string) =>
  (Object.entries(STORY_WORDS.en).find(([one]) => one === key) ?? [])[1];
const party = (name: string) =>
  waitingParties(WEDDING.guests).find(({ lead }) => lead.id === guestId(name))!;

describe('the demo’s own words', () => {
  it.each(LANGUAGES)('are whole in %s, slots and all', (language) => {
    const words = STORY_WORDS[language];
    expect(new Set(Object.keys(words).map(bare))).toEqual(
      new Set(Object.keys(STORY_WORDS.en).map(bare)),
    );
    for (const [key, value] of Object.entries(words)) {
      const slots = (text: string | undefined) => (text?.match(/\{\{\w+/gu) ?? []).sort();
      const english = wordsAt(key) ?? wordsAt(`${bare(key)}_other`);
      expect(slots(value), key).toEqual(slots(english));
    }
  });

  it('hold together where a line may turn', () => {
    expect(
      [
        'Amaka Eze + 1',
        'Not seated yet · 0',
        'Near the stage · Round table · 0 of 10',
        'By the garden · Mesa redonda · 0 de 10 · 1 reservado · 2 inutilizables',
        'Jumoke Salako, Kunle Aina, Kelechi Obi and 1 more',
        'Adebayo Ogunlesi y 1 acompañante tienen asiento en Table 5, asientos 9 y 10.',
        'Em Table 3 resta 1 lugar livre. Os acompanhantes são 2.',
        'La sala debe medir entre 2 m y 500 m.',
        'between 6 ft 7 in and 1640 ft 5 in.',
        'Escolha quem vai sentar em Table 3, lugar 10. É o último.',
      ].map(tied),
    ).toEqual([
      'Amaka Eze +\u00a01',
      'Not seated yet\u00a0·\u00a00',
      'Near the stage\u00a0· Round table\u00a0· 0\u00a0of\u00a010',
      'By the garden\u00a0· Mesa redonda\u00a0· 0\u00a0de\u00a010\u00a0· 1\u00a0reservado\u00a0· 2\u00a0inutilizables',
      'Jumoke Salako, Kunle Aina, Kelechi Obi and 1\u00a0more',
      'Adebayo Ogunlesi y 1\u00a0acompañante tienen asiento en Table\u00a05, asientos 9\u00a0y\u00a010.',
      'Em Table 3 resta 1 lugar livre. Os acompanhantes são\u00a02.',
      'La sala debe medir entre 2\u00a0m y 500\u00a0m.',
      'between 6\u00a0ft\u00a07\u00a0in and 1640\u00a0ft 5\u00a0in.',
      'Escolha quem vai sentar em Table\u00a03, lugar\u00a010. É o último.',
    ]);
  });

  it.each([
    [
      'en',
      'Marta Silva is at Table 3, seat 4 · Near the stage.',
      'Marta Silva is at Table 3, seat 4.',
    ],
    [
      'es',
      'Marta Silva tiene asiento en Table 3, asiento 4, en la zona Near the stage.',
      'Marta Silva tiene asiento en Table 3, asiento 4.',
    ],
    [
      'fr',
      'Marta Silva a une place à Table 3, place 4, dans la zone Near the stage.',
      'Marta Silva a une place à Table 3, place 4.',
    ],
    [
      'pt',
      'Marta Silva tem lugar em Table 3, lugar 4, na zona Near the stage.',
      'Marta Silva tem lugar em Table 3, lugar 4.',
    ],
  ] as const)(
    'say where a guest sits, and no zone when the table has none, in %s',
    (language, zoned, bare) => {
      const { t } = speechIn(language);
      const chair = { kind: 'table' as const, id: table(3), seat: 4 };
      const noZone = {
        ...WEDDING,
        tables: WEDDING.tables.map((one) => ({ ...one, sectionId: null })),
      };
      expect([WEDDING, noZone].map((plan) => foundSaid(t, plan, 'Marta Silva', chair))).toEqual([
        zoned,
        bare,
      ]);
    },
  );

  it('say the zone of a guest in a row or a single seat too', () => {
    const { t } = speechIn('en');
    const said = ['Adaora Nnamdi', 'Kosi Nnamdi'].map((name) =>
      foundSaid(t, WITH_ROW_AND_SEAT, name, guestOf(WITH_ROW_AND_SEAT, guestId(name))!.seat!),
    );
    expect(said).toEqual([
      'Adaora Nnamdi is at Row A, seat 1 · By the garden.',
      'Kosi Nnamdi is at Seat A · By the garden.',
    ]);
  });

  it('take each language’s own plural at nought, one, two and a million', () => {
    const guests = LANGUAGES.map((language) => {
      const { t } = speechIn(language);

      return [0, 1, 2, 1_000_000].map((count) => story(t, 'guestCount', { count }));
    });
    expect(guests).toEqual([
      ['0 guests', '1 guest', '2 guests', '1,000,000 guests'],
      ['0 invitados', '1 invitado', '2 invitados', '1.000.000 de invitados'],
      ['0 invité', '1 invité', '2 invités', '1\u202f000\u202f000 d’invités'],
      ['0 convidados', '1 convidado', '2 convidados', '1\u00a0000\u00a0000 de convidados'],
    ]);
  });

  it('keep the held chairs apart from the unusable ones in every language', () => {
    expect(LANGUAGES.map((language) => asideWords(speechIn(language).t, 1, 2))).toEqual([
      '1 held · 2 unusable',
      '1 reservado · 2 inutilizables',
      '1 réservée · 2 inutilisables',
      '1 reservado · 2 inutilizáveis',
    ]);
  });

  it('name a new table in the reader’s language', () => {
    expect(LANGUAGES.map((language) => tableNamed(language)(4))).toEqual([
      'Table 4',
      'Mesa 4',
      'Table 4',
      'Mesa 4',
    ]);
  });
});

describe('in English', () => {
  const { t } = speechIn('en');

  it('asks for a table by the whole party', () => {
    expect(promptFor(t, party('Amaka Eze'))).toBe('Now pick a table for Amaka Eze.');
    expect(promptFor(t, party('Adebayo Ogunlesi'))).toBe(
      'Now pick a table for Adebayo Ogunlesi and 1 guest.',
    );
  });

  it('says who and where a retry will seat', () => {
    const seat = { kind: 'table', id: table(3), seat: 9 } as const;
    expect(retryLabel(t, 'Amaka Eze', 0, chairPlace(t, WEDDING, seat))).toBe(
      'Amaka Eze · Table 3, seat 9',
    );
    expect(retryLabel(t, 'Adebayo Ogunlesi', 1, 'Table 5')).toBe(
      'Adebayo Ogunlesi and 1 guest · Table 5',
    );
  });

  it('lists the chairs in order, whatever order they were taken in', () => {
    expect(chairList('en', [10, 9])).toBe('9 and 10');
    expect(chairList('en', [10, 1, 9])).toBe('1, 9 and 10');
  });

  it('keeps the held chairs apart from the unusable ones', () => {
    expect(asideWords(t, 0, 0)).toBeNull();
    expect(asideWords(t, 1, 0)).toBe('1 held');
    expect(asideWords(t, 1, 2)).toBe('1 held · 2 unusable');
  });
});

describe('the presets, as the story’s table has them', () => {
  const sizes = (system: 'metric' | 'us') =>
    PRESETS.map((preset) => presetSize(sizesIn(speechIn('en'), system), preset));

  const whole = (size: string) =>
    size
      .split(' × ')
      .map((side) => side.replaceAll(' ', '\u00a0'))
      .join(' × ');

  it('in metres', () => {
    expect(sizes('metric')).toEqual(['6 m × 8 m', '10 m × 15 m', '18 m × 24 m'].map(whole));
  });

  it('in feet and inches, each side in one piece', () => {
    expect(sizes('us')).toEqual(
      ['19 ft 8 in × 26 ft 3 in', '32 ft 10 in × 49 ft 3 in', '59 ft 1 in × 78 ft 9 in'].map(whole),
    );
  });

  it('in the organisation’s units and the reader’s language', () => {
    const spanish = sizesIn(speechIn('es'), 'us');
    expect(presetSize(spanish, PRESETS[0])).toMatch(/^19\s\S+\s8\s\S+ × 26\s\S+\s3\s\S+$/u);
    expect(spanish.unit).toBeNull();
  });
});

describe('the shortest and the longest room', () => {
  it.each(
    LANGUAGES.flatMap((language) =>
      (['metric', 'us'] as const).map((system) => [language, system] as const),
    ),
  )('can be typed as they are shown, in %s and %s', (language, system) => {
    const { limit } = sizesIn(speechIn(language), system);
    const [width, length] = [limit(ROOM_MINIMUM_CM), limit(ROOM_MAXIMUM_CM)];
    const read = readRoom({ name: '', width, length }, system, language);
    expect([width, read.width.kind, length, read.length.kind]).toEqual([width, 'cm', length, 'cm']);
  });

  it.each(LANGUAGES)('and so can every example a hint gives, in %s', (language) => {
    const { t } = speechIn(language);
    const read = (hint: string, system: 'metric' | 'us') =>
      (hint.match(/\d[^·;]*?(?=, (?=\d)| (?:or|o|ou) |(?<!pol)\.$|$)/gu) ?? []).map((width) => {
        const { width: side } = readRoom({ name: '', width, length: width }, system, language);

        return side.kind === 'cm' ? side.cm : `${width}: ${side.kind}`;
      });
    expect(read(story(t, 'metresHint'), 'metric')).toEqual([375]);
    expect(read(story(t, 'feetHint'), 'us')).toEqual([381, 381, 381, 381]);
  });

  it('carry their unit in both systems', () => {
    expect(sizesIn(speechIn('en'), 'metric').limit(ROOM_MAXIMUM_CM)).toBe('500 m');
    expect(sizesIn(speechIn('en'), 'us').limit(ROOM_MAXIMUM_CM)).toBe('1640 ft 5 in');
  });
});
