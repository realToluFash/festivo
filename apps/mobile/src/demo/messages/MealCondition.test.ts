import { describe, expect, it } from 'vitest';

import { MEAL_GROUP, MEAL_NOBODY_DUE, MEAL_TO_STATES, MEAL_WORDS } from './MealCondition.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  type Action,
  type Messages,
  blankDraft,
  draftChip,
  draftLine,
  losesMeals,
  messagesStateOf,
  previewable,
  reduce,
  startOf,
} from './MessagesModel.ts';
import {
  BOOK,
  countIn,
  leftToAdd,
  mealLost,
  saveRefusal,
  toStartOf,
  usableSaved,
  whoMatches,
} from './ToAudience.ts';
import { GROUPS, MEAL_FAMILY } from './ToSample.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const draftOf = (m: Messages) => m.draft ?? blankDraft();
const NO_MEALS = { ...BOOK, saved: [...BOOK.saved, MEAL_FAMILY], noMeals: true };

describe('the meal condition on To (sc-216614)', () => {
  it('matches who replied for a party that owes a choice, each once and all of them coming', () => {
    const who = whoMatches(['mealPending'], GROUPS);

    expect(who).toHaveLength(7);
    expect(new Set(who.map((one) => one.name)).size).toBe(7);
    expect(who.every((one) => one.reply === 'coming')).toBe(true);
  });

  it('narrows by group, down to nobody in Work', () => {
    expect(countIn(MEAL_FAMILY.conditions, GROUPS)).toBe(2);
    expect(countIn(['mealPending', 'group:work'], GROUPS)).toBe(0);
  });

  it('is offered after Not sure yet and before Is in group, once', () => {
    const left = leftToAdd([], BOOK);

    expect(left.slice(left.indexOf('notSure'), left.indexOf('group') + 1)).toEqual([
      'notSure',
      'mealPending',
      'group',
    ]);
    expect(leftToAdd(['mealPending'], BOOK)).not.toContain('mealPending');
  });
});

describe('To without access to meal choices', () => {
  it('offers neither the option nor the saved audiences that hold it, and still holds their names', () => {
    expect(leftToAdd([], NO_MEALS)).not.toContain('mealPending');
    expect(usableSaved(NO_MEALS)).toEqual(BOOK.saved);
    expect(saveRefusal(MEAL_FAMILY.name, NO_MEALS)).not.toBeNull();
  });

  it('keeps every other condition', () => {
    expect(leftToAdd([], NO_MEALS)).toEqual(
      leftToAdd([], BOOK).filter((kind) => kind !== 'mealPending'),
    );
    expect(mealLost({ kind: 'who', conditions: ['coming'], pick: 'who' }, NO_MEALS)).toBe(false);
  });

  it('refuses Send with the words, no count anywhere, and the chip and the draft kept', () => {
    const before = startOf('mealLost', false);
    const m = run(before, { type: 'send' });

    expect(draftChip(draftOf(before))).toBe('Guests who…');
    expect(m.draft?.step).toBe('write');
    expect(m.draft?.toRefused).toEqual({ words: MEAL_WORDS.en.refusal, at: 'send' });
    expect(m.draft?.audience).toEqual(before.draft?.audience);
    expect(m.draft?.body).toBe(before.draft?.body);
    expect(losesMeals(draftOf(m))).toBe(true);
  });

  it('opens no preview until the condition comes off, then counts again', () => {
    const lost = startOf('mealLostSend', false);
    expect(run(lost, { type: 'preview' }).draft?.step).toBe('write');

    const off = run(lost, {
      type: 'audience',
      audience: { kind: 'who', conditions: ['group:family'], pick: 'who' },
    });
    expect(off.draft?.toRefused).toBeUndefined();
    expect(previewable(draftOf(off))).toBe(true);
    expect(draftChip(draftOf(off))).toMatch(/^Guests who… · \d+ guests$/u);
  });
});

describe('the demo’s states', () => {
  it('links each from its own group, in the language its words are in', () => {
    for (const state of [...MEAL_TO_STATES, MEAL_NOBODY_DUE]) {
      expect(messagesStateOf(state)).toBe(state);
      expect(MESSAGES_BOARDS.some((board) => board.state === state)).toBe(true);
    }
    expect(MEAL_GROUP).toContain('sc-216614');
    expect(toStartOf('mealLostSendFr').refused?.words).toBe(MEAL_WORDS.fr.refusal);
    expect(toStartOf('mealOptionPt').book.mealLanguage).toBe('pt');
  });

  it('sends nothing when nobody matched at its time, and counts nobody', () => {
    const draft = draftOf(startOf(MEAL_NOBODY_DUE, false));

    expect(draftLine(draft)).toBe('Nobody matched when it was due, 09:00 · sent nothing');
    expect(draftChip(draft)).toBe(`Guests who… ${MEAL_WORDS.en.option}`);
  });
});
