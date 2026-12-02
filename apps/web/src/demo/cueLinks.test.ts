import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

import {
  CUE_STATES,
  CUE_WORDS,
  type CueAnswer,
  type CueStateName,
  cueLinkOf,
  cuePage,
  cueTime,
  headerLine,
  keyOfSlug,
  ownerKey,
  ownersOf,
  slugOf,
  worldOf,
} from './cueLinks.ts';
import { sampleItems } from './schedule.ts';

const KEMI = 'kemi adebayo';

function answer(state: CueStateName, key = KEMI): CueAnswer {
  return cuePage(worldOf(CUE_STATES[state]), key);
}

function cues(state: CueStateName, key = KEMI) {
  const shown = answer(state, key);

  if (shown.kind !== 'cues') throw new Error(`expected cues, got ${shown.kind}`);

  return shown;
}

describe('owners', () => {
  it('match ignoring case and extra spaces', () => {
    expect(ownerKey('  Kemi   ADEBAYO ')).toBe(KEMI);
  });

  it('are one per name, named as on their earliest item', () => {
    const items = CUE_STATES.sameName.items();
    const kemi = ownersOf(items).filter((one) => one.key === KEMI);

    expect(kemi).toEqual([{ key: KEMI, name: 'Kemi Adebayo' }]);
  });

  it('leave out items with no owner', () => {
    expect(ownersOf(sampleItems()).map((one) => one.name)).not.toContain('');
    expect(ownersOf(sampleItems().map((one) => ({ ...one, owner: null })))).toEqual([]);
  });
});

describe('the cue page', () => {
  it('shows the running cue under You’re on and the rest under Later', () => {
    const shown = cues('running');

    expect(shown.on.title).toBe('Grand entrance');
    expect(shown.on.about).toBe('2026-11-06T17:20');
    expect(shown.later.map((one) => one.title)).toEqual(['Speeches']);
    expect(shown.left).toBe(2);
  });

  it('shows only the owner’s own items', () => {
    const shown = cues('running');
    const ids = [shown.on, ...shown.later].map((one) => one.id);

    expect(ids).toEqual(['entrance', 'speeches']);
  });

  it('answers nothing about lateness, guests, owners or planned times', () => {
    expect(Object.keys(cues('running').on).sort()).toEqual([
      'about',
      'id',
      'note',
      'place',
      'title',
    ]);
  });

  it('takes the next cue when none is running', () => {
    const shown = cues('next');

    expect(shown.on.title).toBe('Grand entrance');
    expect(shown.on.about).toBe('2026-11-06T17:00');
  });

  it('rounds a running start down to 5 minutes, 19:22 reading 19:20', () => {
    const shown = cues('runningNote');

    expect(shown.on.about).toBe('2026-11-06T19:20');
    expect(cueTime(shown.on.about, 'en')).toBe('19:20');
    expect(shown.later).toEqual([]);
    expect(shown.left).toBe(1);
  });

  it('uses planned times before the night starts', () => {
    const shown = cues('before');

    expect([shown.on, ...shown.later].map((one) => one.about)).toEqual([
      '2026-11-06T17:00',
      '2026-11-06T19:15',
    ]);
  });

  it('counts every cue not done and not skipped, the one under You’re on included', () => {
    expect(cues('sameName').left).toBe(3);
  });

  it('leaves done and skipped cues out, then has nothing left', () => {
    expect(answer('allDone')).toEqual({
      kind: 'allDone',
      name: 'Kemi Adebayo',
      organiser: 'Ire Events',
    });
    expect(answer('allSkipped').kind).toBe('allDone');
  });

  it('ends with the thank-you once the event is Finished or called off', () => {
    expect(answer('ended')).toEqual({ kind: 'ended', name: 'Kemi Adebayo' });
  });

  it('does not work once replaced, or for a name no item carries', () => {
    expect(answer('replaced')).toEqual({ kind: 'gone' });
    expect(answer('running', 'tunde bakare')).toEqual({ kind: 'gone' });
  });

  it('works again when an item carries the name again', () => {
    const world = worldOf(CUE_STATES.running);
    const without = world.items.map((one) =>
      one.owner === 'Kemi Adebayo' ? { ...one, owner: null } : one,
    );

    expect(cuePage({ ...world, items: without }, KEMI)).toEqual({ kind: 'gone' });
    expect(cuePage(world, KEMI).kind).toBe('cues');
  });
});

describe('the header line', () => {
  it('reads role, place and the count', () => {
    expect(headerLine(cues('running'), 'en')).toBe('MC · Ballroom · 2 left tonight');
  });

  it('leaves out a part the You’re on cue lacks, with its separator', () => {
    expect(headerLine(cues('noRole'), 'en')).toBe('Ballroom · 2 left tonight');
    expect(headerLine(cues('noPlace'), 'en')).toBe('MC · 2 left tonight');
  });

  it('says 1 left tonight for one', () => {
    expect(headerLine(cues('runningNote'), 'en')).toBe('MC · Ballroom · 1 left tonight');
  });
});

describe('links', () => {
  it('find an owner from the demo’s address', () => {
    expect(keyOfSlug(sampleItems(), slugOf(KEMI))).toBe(KEMI);
    expect(keyOfSlug(sampleItems(), 'tunde-bakare')).toBeNull();
  });

  it('change when replaced', () => {
    expect(cueLinkOf(KEMI)).not.toBe(cueLinkOf(KEMI, 1));
    expect(cueLinkOf(KEMI)).toMatch(/^https:\/\/soirely\.app\/c\/[A-Za-z0-9]{22}$/);
  });

  it('read every time on the 24-hour clock, in every language', () => {
    for (const lang of ['en', 'es', 'fr', 'pt'] as const)
      expect(cueTime('2026-11-06T19:20', lang)).toBe('19:20');
  });
});

describe('the gone page', () => {
  it('says what the staff link ships, word for word, in every language', () => {
    for (const [lang, locale] of [
      ['en', en],
      ['es', es],
      ['fr', fr],
      ['pt', pt],
    ] as const) {
      const words = CUE_WORDS[lang];

      expect([words.goneTitle, words.goneBody, words.goneNext, words.foot]).toEqual([
        locale.staffLink.goneTitle,
        locale.staffLink.goneBody,
        locale.staffLink.goneNext,
        locale.staffLink.foot,
      ]);
    }
  });
});
