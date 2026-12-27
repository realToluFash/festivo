import { ROOM_MAXIMUM_CM, ROOM_MINIMUM_CM, waitingParties } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { PRESETS, readRoom } from './seatingRoomRules.ts';
import { WEDDING, guestId, table } from './seatingRoomSample.ts';
import {
  LANGUAGES,
  STORY_WORDS,
  asideWords,
  chairList,
  chairPlace,
  presetSize,
  promptFor,
  retryLabel,
  sizesIn,
  speechIn,
  tableNamed,
} from './seatingRoomWords.ts';

const PLURAL = /_(?:one|many|other)$/u;
const bare = (key: string) => key.replace(PLURAL, '');
const wordsAt = (key: string) =>
  (Object.entries(STORY_WORDS.en).find(([one]) => one === key) ?? [])[1];
const party = (name: string) =>
  waitingParties(WEDDING.guests).find(({ lead }) => lead.id === guestId(name))!;

describe('the demo’s own words', () => {
  it('are whole in every language that has any', () => {
    const wanted = new Set(Object.keys(STORY_WORDS.en).map(bare));
    for (const language of LANGUAGES) {
      const words = STORY_WORDS[language];
      if (words == null) continue;
      expect(new Set(Object.keys(words).map(bare)), language).toEqual(wanted);
      for (const [key, value] of Object.entries(words)) {
        const slots = (text: string | undefined) => (text?.match(/\{\{\w+/gu) ?? []).sort();
        const english = wordsAt(key) ?? wordsAt(`${bare(key)}_other`);
        expect(slots(value), `${language} ${key}`).toEqual(slots(english));
      }
    }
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

  it('in metres', () => {
    expect(sizes('metric')).toEqual(['6 m × 8 m', '10 m × 15 m', '18 m × 24 m']);
  });

  it('in feet and inches', () => {
    expect(sizes('us')).toEqual([
      '19 ft 8 in × 26 ft 3 in',
      '32 ft 10 in × 49 ft 3 in',
      '59 ft 1 in × 78 ft 9 in',
    ]);
  });

  it('in the organisation’s units and the reader’s language', () => {
    const spanish = sizesIn(speechIn('es'), 'us');
    expect(presetSize(spanish, PRESETS[0])).toMatch(/19 .+ 8 .+ × 26 .+ 3 .+/u);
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

  it('carry their unit in both systems', () => {
    expect(sizesIn(speechIn('en'), 'metric').limit(ROOM_MAXIMUM_CM)).toBe('500 m');
    expect(sizesIn(speechIn('en'), 'us').limit(ROOM_MAXIMUM_CM)).toBe('1640 ft 5 in');
  });
});
