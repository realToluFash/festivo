import { describe, expect, it } from 'vitest';

import { type Reply } from '../addingGuests/addingGuestsRules.ts';
import { speechIn } from '../addingGuests/addingGuestsWords.ts';
import {
  EMPTY_DRAFT,
  FORM_ORDER,
  type Save,
  checkedAgain,
  errorsOf,
  heard,
  nameListed,
  needsCount,
  newSubmission,
  retried,
} from './guestFormRules.ts';
import { BEFORE, KELECHI } from './guestFormSample.ts';
import {
  STARTS,
  STATE_KEYS,
  type StateKey,
  companionAt,
  saveOf,
  startOf,
  stateHref,
  stateKeyOf,
} from './guestFormStates.ts';

const { t } = speechIn('en');
const openedAt = (state: StateKey) => {
  const start = startOf(state);
  const sent = newSubmission('evt', start.draft);

  return { start, sent, save: saveOf(start, sent) };
};
const answered = (state: StateKey, press: (save: Save) => Save, reply?: Reply) => {
  const { start, sent, save } = openedAt(state);

  return heard(press(save), sent.key, reply ?? start.replies[0] ?? 'saved');
};
const same = (save: Save) => save;

/** What the story and its comments link to. */
const LINKED = `
  blank filled otherBlank otherRefused companion companionBlank unnamed ten
  removedNamed removedUnnamed noName wrong duplicate discard offline checking
  unconfirmed noResend refused refusedSame added addedOne addedTwo
`;

describe('the states', () => {
  it('keeps every link the story has', () => {
    const linked = LINKED.trim().split(/\s+/u);

    expect(linked).toHaveLength(23);
    for (const key of linked) expect(stateKeyOf(key)).toBe(key);
    expect(stateKeyOf('nothing')).toBe('blank');
    expect(stateHref('tip')).toBe('/demo/add-guest?state=tip');
  });

  it('draws every approved board but the option not taken and the larger text, each once', () => {
    const drawn = STATE_KEYS.flatMap((key): (number | string)[] => [...STARTS[key].boards]);
    const all = Array.from({ length: 42 }, (_, at) => at + 1);
    const screens = drawn.filter((board) => typeof board === 'number').sort((a, b) => a - b);

    expect(screens).toEqual(all.filter((board) => board !== 31 && board !== 19));
    expect(new Set(drawn.filter((board) => typeof board === 'string'))).toEqual(
      new Set(['35a', '35b', '101', '101a', '101b']),
    );
  });

  it('opens a refused form in the first field that is refused, and no other on one', () => {
    for (const key of STATE_KEYS) {
      const { refused, draft, cursor } = startOf(key);
      const wrong = Object.keys(errorsOf(t, () => 'United Kingdom', draft));
      if (refused) expect(cursor, key).toBe(FORM_ORDER.find((field) => wrong.includes(field)));
      else if (!['blank', 'greetTip', 'otherTicked', 'otherBlank'].includes(key))
        expect(wrong, key).toEqual([]);
    }
  });

  it('keeps the address and the number typed when the name is what is missing', () => {
    expect(startOf('noName').draft).toEqual({
      ...EMPTY_DRAFT,
      email: 'kelechi.nwosu@example.com',
      number: '7700 900456',
    });
  });

  it('says 2 noted while an Other is blank', () => {
    for (const key of ['otherTicked', 'allergyRefused', 'otherBlank', 'otherRefused'] as const)
      expect(needsCount(startOf(key).draft.needs), key).toBe(2);
  });

  it('has the second name on the list already, and Kelechi Nwosu not yet', () => {
    expect(nameListed(BEFORE, startOf('duplicate').draft.fullName)).toBe(true);
    expect(nameListed(BEFORE, startOf('refusedSame').draft.fullName)).toBe(true);
    expect(nameListed(BEFORE, KELECHI.fullName)).toBe(false);
  });

  it('opens each companion’s sheet, and removes each kind of row', () => {
    expect(companionAt(startOf('companion'))?.name).toBe('Obinna Eze');
    expect(companionAt(startOf('companionBlank'))?.name).toBe('');
    expect(companionAt(startOf('filled'))).toBeNull();
    expect(startOf('removedNamed').draft.companions.removed?.name).toBe('Obinna Eze');
    expect(startOf('removedUnnamed').draft.companions.removed?.name).toBe('');
  });

  it('adds none, one and two companions', () => {
    const counts = (['added', 'addedOne', 'addedTwo'] as const).map(
      (key) => startOf(key).draft.companions.items.length,
    );

    expect(counts).toEqual([0, 1, 2]);
    expect(startOf('addedOne').draft.companions.items[0]?.name).toBe('');
  });
});

describe('how the saving states answer', () => {
  it('leaves a check and a retry with nothing found not known, never not added', () => {
    expect(answered('checking', same)).toMatchObject({ at: 'unknown', replays: true });
    expect(answered('retrying', same)).toMatchObject({ at: 'unknown', replays: true });
    expect(answered('unconfirmed', retried)).toMatchObject({ at: 'unknown', replays: true });
    expect(answered('noResend', checkedAgain)).toMatchObject({ at: 'unknown', replays: false });
  });

  it('offers no retry where the same details cannot be sent again', () => {
    const { save } = openedAt('noResend');

    expect(retried(save)).toBe(save);
  });

  it('confirms the next one', () => {
    expect(answered('unconfirmed', checkedAgain, 'saved').at).toBe('saved');
    expect(answered('noResend', checkedAgain, 'saved').at).toBe('saved');
  });

  it('opens a refusal and an offline press on the form as it was sent', () => {
    expect(openedAt('refused').save).toEqual({ at: 'form', trouble: 'refused' });
    expect(openedAt('offline').save).toEqual({ at: 'form', trouble: 'offline' });
    expect(startOf('refused').draft).toBe(KELECHI);
  });
});
