import { describe, expect, it } from 'vitest';

import { totalsOf } from '../guestList/guestListRules.ts';
import { named } from '../guestList/guestListSample.ts';
import { type FullEvent, fullAt, fullGuests, roomOf } from './addingGuestsNaming.ts';
import {
  limitWords,
  notAddedWords,
  roomAfter,
  roomLine,
  roomLinesWithin,
} from './addingGuestsRoom.ts';
import { LANGUAGES, speechIn } from './addingGuestsWords.ts';

const NB = '\u00a0';
const roomAt = (key: FullEvent) => {
  const room = roomOf(fullAt(key).told.event, fullGuests(key));
  if (room == null) throw new Error(`${key} has no limit to come to.`);

  return room;
};
const ROOM = roomAt('naming');
const EIGHT = { fix: 0, listed: 1, same: 0, guests: 6, places: 2, people: 8 };

const at = (adding: number, room = ROOM) => {
  const after = roomAfter(room, adding);
  if (after == null) throw new Error(`${adding} more come near the limit.`);

  return after;
};

describe('an event nearly as full as its plan allows (AG-06)', () => {
  it('has the guests the boards count, and the one whose name was picked', () => {
    expect(totalsOf(fullGuests('naming'))).toEqual({ guests: 86, people: 93, notYetInvited: 12 });
    expect(named('Kwame Mensah', fullGuests('naming'))).toMatchObject({
      reply: 'coming',
      group: 'Family',
    });
    expect(new Set(fullGuests('naming').map(({ id }) => id)).size).toBe(86);
  });

  it('says how many are too many, then that they fit exactly, then what is left', () => {
    const { t } = speechIn('en');

    expect([9, 8, 7, 6, 5].map((adding) => roomLine(t, at(adding)))).toEqual([
      'Make room for 2 more to add these.',
      'Make room for 1 more to add these.',
      'No room left on your plan after these.',
      'Room for 1 more on your plan',
      'Room for 2 more on your plan',
    ]);
    expect(roomAfter({ ...ROOM, listed: 60 }, 8)).toBeNull();
    expect(roomAfter(null, 8)).toBeNull();
  });

  it('knows each line a review can come to, at its longest, before it does', () => {
    const { t } = speechIn('en');
    const words = (room: typeof ROOM | null, most: number) =>
      roomLinesWithin(t, room, most).map((line) => line.words);

    expect(words(ROOM, 60)).toEqual([
      'Room for 7 more on your plan',
      'No room left on your plan after these.',
      'Make room for 53 more to add these.',
    ]);
    expect(words(ROOM, 6)).toEqual(['Room for 7 more on your plan']);
    expect(words({ ...ROOM, listed: 100 }, 1)).toEqual([
      'No room left on your plan after these.',
      'Make room for 1 more to add these.',
    ]);
    expect(words(null, 60)).toEqual([]);
  });

  it('leads with the limit and what would make room, in the app’s own words', () => {
    const { title, lines } = limitWords(speechIn('en').t, ROOM, at(8));

    expect([title, ...lines.map(({ words }) => words)]).toEqual([
      'Your plan allows 100 people per event',
      '101 of 100 people\u00a0· companions count as people\u00a0· Free plan',
      'Morayo’s naming ceremony has 93 on its list. Make room for 1 more to add these:',
      'Remove rows or places for companions here.',
      'Remove a guest from the list, on the web.',
      'Solo has no limit on people per event.',
    ]);
  });

  it('says who was not added, with companions only where there are some', () => {
    const { t } = speechIn('en');

    expect(notAddedWords(t, ROOM, at(8), EIGHT).line).toBe(
      '6 people and 2 companions were not added. Morayo’s naming ceremony has 93 people on its list.',
    );
    expect(notAddedWords(t, ROOM, at(8), { ...EIGHT, guests: 8, places: 0 }).line).toBe(
      '8 people were not added. Morayo’s naming ceremony has 93 people on its list.',
    );
  });

  it('has the line at Add in each language', () => {
    const lines = (adding: number) =>
      LANGUAGES.map((language) => roomLine(speechIn(language).t, at(adding)));

    expect(lines(8)).toEqual([
      'Make room for 1 more to add these.',
      'Libere 1 plaza para añadir a estas personas.',
      'Libérez 1 place pour ajouter ces personnes.',
      'Liberte 1 lugar para adicionar estas pessoas.',
    ]);
    expect(lines(7).slice(1)).toEqual([
      'Si las añade, no quedarán plazas en su plan.',
      'Après cet ajout, il ne restera aucune place dans votre forfait.',
      'Se as adicionar, não ficarão lugares no seu plano.',
    ]);
    expect(
      LANGUAGES.map((language) => limitWords(speechIn(language).t, ROOM, at(8)).title)[2],
    ).not.toContain(`${NB}${NB}`);
  });
});

describe('who reads the limit, and whose limit it is (AG-06)', () => {
  const { t } = speechIn('en');
  const limitAt = (key: FullEvent) => {
    const room = roomAt(key);
    const { title, lines, way } = limitWords(t, room, at(8, room));

    return { way, words: [title, ...lines.map(({ words }) => words)] };
  };

  it('tells a member who can change the plan that it is not changed in the app', () => {
    expect(limitAt('naming').way).toBe('ask');
    const { way, words } = limitAt('billing');

    expect([way, ...words.slice(-2)]).toEqual([
      'inApp',
      'Solo has no limit on people per event.',
      'The plan cannot be changed in the app.',
    ]);
    expect(notAddedWords(t, roomAt('billing'), at(8, roomAt('billing')), EIGHT).way).toBe('inApp');
  });

  it('says how long a raised limit lasts, and what the plan allows after it', () => {
    expect(limitAt('raised')).toEqual({
      way: 'ask',
      words: [
        'Soirely support raised your limit to 150 people per event',
        'The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 100.',
        `151 of 150 people${NB}· companions count as people${NB}· raised by Soirely support`,
        'Morayo’s naming ceremony has 143 on its list. Make room for 1 more to add these:',
        'Remove rows or places for companions here.',
        'Remove a guest from the list, on the web.',
      ],
    });
  });

  it('has the ceiling whatever the plan, with nobody to ask, and no line at Add once they fit', () => {
    const room = roomAt('ceiling');

    expect(limitAt('ceiling')).toEqual({
      way: null,
      words: [
        'An event can have up to 10,000 people',
        `10,001 of 10,000 people${NB}· companions count as people`,
        'Lagos children’s hospital gala has 9,993 on its list. Make room for 1 more to add these:',
        'Remove rows or places for companions here.',
        'Remove a guest from the list, on the web.',
      ],
    });
    expect(roomLine(t, at(8, room))).toBe('Make room for 1 more to add these.');
    expect(roomAfter(room, 7)).toBeNull();
    expect(roomAfter({ ...ROOM, listed: 9993 }, 8)?.by).toBe('ceiling');
  });
});
