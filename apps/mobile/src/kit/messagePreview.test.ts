import type { GuestMessagePreview, PickableGuest } from '@soirely/api-client';
import { TOKEN_CLOSE, TOKEN_OPEN } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { ALL_GUESTS, quickWho, whoKey } from './guestMessages.ts';
import {
  type PreviewPerson,
  type Previewing,
  peopleAmong,
  peopleInTo,
  previewAnswered,
  previewBandGone,
  previewChosen,
  previewLines,
  previewOpens,
  previewRetried,
} from './messagePreview.ts';

const guest = (id: string, name: string, language = 'en'): PickableGuest => ({
  id,
  name,
  flag: null,
  language,
});
const GUESTS = [
  guest('g3', 'Kwame Mensah'),
  guest('g1', 'Camille Dubois', 'fr'),
  guest('g2', 'Amaka Obi'),
];
const PEOPLE = peopleInTo(GUESTS, {}, ALL_GUESTS, [], 'en') ?? [];
const PREVIEW: GuestMessagePreview = {
  guest: {
    id: 'g2',
    name: 'Amaka Obi',
    greetAs: null,
    language: 'en',
    languageFrom: 'organisation',
  },
  notices: [{ channel: 'email', subject: 'A message', text: 'Read it on your page.' }],
};
const token = (name: string) => `${TOKEN_OPEN}${name}${TOKEN_CLOSE}`;
const filling = (who: string): Previewing => ({
  who,
  load: { kind: 'filling' },
  goneSaid: null,
  askedFor: null,
});

describe('Preview as', () => {
  it('lists everyone To reaches, A to Z', () => {
    expect(PEOPLE.map((one) => one.name)).toEqual(['Amaka Obi', 'Camille Dubois', 'Kwame Mensah']);
  });

  it('lists only the guests a choice matches, without those found gone', () => {
    const people = peopleInTo(GUESTS, { coming: ['g1', 'g3'] }, quickWho('coming'), ['g3'], 'en');

    expect(people?.map((one) => one.id)).toEqual(['g1']);
  });

  it('waits for both lists', () => {
    expect(peopleInTo(null, {}, ALL_GUESTS, [], 'en')).toBeNull();
    expect(peopleInTo(GUESTS, {}, quickWho('coming'), [], 'en')).toBeNull();
  });

  it('opens on the first person, and on whoever was last previewed while they are still in To', () => {
    expect(previewOpens(null, PEOPLE)?.who).toBe('g2');
    expect(previewOpens(filling('g1'), PEOPLE)?.who).toBe('g1');
    expect(previewOpens(filling('gx'), PEOPLE)?.who).toBe('g2');
    expect(previewOpens(null, [])).toBeNull();
  });

  it('fills in someone newly chosen, and choosing the one shown changes nothing', () => {
    const shown: Previewing = {
      who: 'g2',
      load: { kind: 'filled', preview: PREVIEW },
      goneSaid: null,
      askedFor: null,
    };

    expect(previewChosen(shown, 'g1').load.kind).toBe('filling');
    expect(previewChosen(shown, 'g2').load.kind).toBe('filled');
  });
});

describe("Preview as, for a message's own guests (sc-3963)", () => {
  it('keeps only those it reaches, A to Z, without anyone gone', () => {
    expect(peopleAmong(GUESTS, ['g3', 'g1', 'g2'], ['g2'], 'en')?.map((p) => p.name)).toEqual([
      'Camille Dubois',
      'Kwame Mensah',
    ]);
  });

  it('waits for the guests to be read', () => {
    expect(peopleAmong(null, ['g1'], [], 'en')).toBeNull();
  });
});

describe('the preview filled in', () => {
  it('shows the page once the API answers', () => {
    const after = previewAnswered(filling('g2'), PEOPLE, { kind: 'filled', preview: PREVIEW });

    expect(after).toEqual({
      kind: 'shown',
      previewing: {
        who: 'g2',
        load: { kind: 'filled', preview: PREVIEW },
        goneSaid: null,
        askedFor: null,
      },
      gone: null,
    });
  });

  it('moves a guest the API answers 404 for to the next person, A to Z, and says so', () => {
    const after = previewAnswered(filling('g2'), PEOPLE, { kind: 'gone' });

    expect(after).toEqual({
      kind: 'shown',
      previewing: {
        who: 'g1',
        load: { kind: 'filling' },
        goneSaid: { name: 'Amaka Obi', next: 'Camille Dubois' },
        askedFor: 'Amaka Obi',
      },
      gone: 'g2',
    });
  });

  it('names the guest the host asked for when a run of 404s ends on someone left (sc-124548)', () => {
    const first = previewAnswered(filling('g2'), PEOPLE, { kind: 'gone' });
    if (first.kind !== 'shown') throw new Error('expected the preview to move on');
    const left = PEOPLE.filter((one) => one.id !== 'g2');

    expect(previewAnswered(first.previewing, left, { kind: 'gone' })).toEqual({
      kind: 'shown',
      previewing: {
        who: 'g3',
        load: { kind: 'filling' },
        goneSaid: { name: 'Amaka Obi', next: 'Kwame Mensah' },
        askedFor: 'Amaka Obi',
      },
      gone: 'g1',
    });
  });

  it('names the guest the host asked for when a run of 404s ends with nobody left (sc-124548)', () => {
    let now = filling('g2');
    let left: readonly PreviewPerson[] = PEOPLE;
    for (const id of ['g2', 'g1']) {
      const after = previewAnswered(now, left, { kind: 'gone' });
      if (after.kind !== 'shown') throw new Error('expected the preview to move on');
      now = after.previewing;
      left = left.filter((one) => one.id !== id);
    }

    expect(previewAnswered(now, left, { kind: 'gone' })).toEqual({
      kind: 'nobodyLeft',
      name: 'Amaka Obi',
      gone: 'g3',
    });
  });

  it('names the guest Try again was for, not one asked for before it (sc-124548)', () => {
    const moved = previewAnswered(filling('g2'), PEOPLE, { kind: 'gone' });
    if (moved.kind !== 'shown') throw new Error('expected the preview to move on');
    const left = PEOPLE.filter((one) => one.id !== 'g2');
    const failed = previewAnswered(moved.previewing, left, { kind: 'failed' });
    if (failed.kind !== 'shown') throw new Error('expected the preview to stay');
    const after = previewAnswered(previewRetried(failed.previewing), left, { kind: 'gone' });
    if (after.kind !== 'shown') throw new Error('expected the preview to move on');

    expect(after.previewing.goneSaid).toEqual({ name: 'Camille Dubois', next: 'Kwame Mensah' });
  });

  it('closes with nobody left when the last person is no longer a guest', () => {
    const last = PEOPLE.filter((one) => one.id === 'g3');

    expect(previewAnswered(filling('g3'), last, { kind: 'gone' })).toEqual({
      kind: 'nobodyLeft',
      name: 'Kwame Mensah',
      gone: 'g3',
    });
  });

  it('fails on a server error, and Try again fills it in again for the same guest', () => {
    const after = previewAnswered(filling('g1'), PEOPLE, { kind: 'failed' });
    if (after.kind !== 'shown') throw new Error('expected the preview to stay');

    expect(after.previewing.load.kind).toBe('failed');
    expect(previewRetried(after.previewing)).toEqual(filling('g1'));
    expect(previewChosen(after.previewing, 'g1').load.kind).toBe('filling');
  });
});

describe('a preview failed under the offline band (sc-124562)', () => {
  const failed: Previewing = { ...filling('g1'), load: { kind: 'failed' } };

  it('fills in again for the same person once the band goes', () => {
    expect(previewBandGone(failed)).toEqual(filling('g1'));
  });

  it('leaves a preview that did not fail as it was', () => {
    const filled: Previewing = { ...filling('g2'), load: { kind: 'filled', preview: PREVIEW } };

    expect(previewBandGone(filled)).toBe(filled);
    expect(previewBandGone(filling('g2'))).toEqual(filling('g2'));
  });

  it('fails again with the connection up as sc-93683 has it, its own Try again back', () => {
    const after = previewAnswered(previewBandGone(failed), PEOPLE, { kind: 'failed' });

    expect(after).toEqual({ kind: 'shown', previewing: failed, gone: null });
  });
});

describe('the lines under the preview', () => {
  it('says who they are greeted as only when the message greets them', () => {
    expect(previewLines(`Dear ${token('greeting')}`, PREVIEW).map((line) => line.key)).toEqual([
      'greetedAsName',
      'languageFrom.organisation',
      'onlyOurs',
    ]);
  });

  it('names their Greet as when they have one', () => {
    const greeted = { ...PREVIEW, guest: { ...PREVIEW.guest, greetAs: 'Auntie Amaka' } };

    expect(previewLines(token('greeting'), greeted)[0]).toEqual({
      key: 'greetedAsGreetAs',
      greetAs: 'Auntie Amaka',
    });
  });

  it('adds the braces line for typed braces, and says a message with no token is sent as written', () => {
    expect(previewLines('See you {Greeting}', PREVIEW).map((line) => line.key)).toEqual([
      'languageFrom.organisation',
      'onlyOurs',
      'typedBraces',
      'nothingToFill',
    ]);
  });
});

describe('peopleInTo, for chosen guests and Guests who…', () => {
  it('reads chosen guests from their ids and conditions from the match kept under their key', () => {
    const who = {
      kind: 'conditions' as const,
      pick: 'who' as const,
      conditions: [{ type: 'coming' as const }, { type: 'hasMobile' as const }],
    };

    expect(
      peopleInTo(GUESTS, {}, { kind: 'chosen', ids: ['g1'] }, [], 'en')?.map((one) => one.id),
    ).toEqual(['g1']);
    expect(peopleInTo(GUESTS, {}, who, [], 'en')).toBeNull();
    expect(
      peopleInTo(GUESTS, { [whoKey(who)]: ['g3'] }, who, [], 'en')?.map((one) => one.id),
    ).toEqual(['g3']);
  });
});
