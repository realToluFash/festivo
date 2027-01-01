import { describe, expect, it } from 'vitest';

import {
  ANSWER_STATES,
  type Answers,
  backToDraft,
  chooseOne,
  isFull,
  removed,
  roleLost,
  saved,
  shownToAll,
} from './GuestAnswersModel.ts';
import { wordsIn } from './GuestAnswersWords.ts';

const held = {
  question: 'Where do we leave\u00a0our bags? ',
  answer: 'At the desk.\n\nUntil 18:00. ',
};
const refusedSixth = (): Answers =>
  saved({
    ...ANSWER_STATES.sixthBack,
    pairs: ANSWER_STATES.five.pairs,
    draft: { ...ANSWER_STATES.sixth.draft, ...held, failed: null, busy: true },
  });
const wordsOf = ({ draft }: Answers) => ({ question: draft?.question, answer: draft?.answer });

describe('questions and answers', () => {
  it('refuses a sixth pair and keeps the words', () => {
    const now = refusedSixth();

    expect(now.pairs).toHaveLength(5);
    expect(now.draft).toMatchObject({ ...held, failed: 'full', busy: false });
  });

  it('comes back from the list with the draft exact after a removal, and then saves it', () => {
    const list = chooseOne(refusedSixth());
    const [first] = list.pairs;
    const fewer = removed({ ...list, removal: { id: first!.id, busy: true, failed: null } });

    expect(fewer.said).toBe('removed');
    expect(wordsOf(fewer)).toEqual(held);

    const back = backToDraft(fewer);

    expect(wordsOf(back)).toEqual(held);
    expect(back.draft?.failed).toBeNull();
    expect(saved(back).pairs).toHaveLength(5);
    expect(saved(back).draft).toBeNull();
  });

  it('comes back with the draft exact when nothing was removed, and still says why', () => {
    const back = backToDraft(chooseOne(refusedSixth()));

    expect(wordsOf(back)).toEqual(held);
    expect(back.draft?.failed).toBe('full');
    expect(back.pairs).toHaveLength(5);
  });

  it('keeps the pair through an unconfirmed removal, then removes it on the retry', () => {
    const lost = removed(ANSWER_STATES.showFullLoses);

    expect(lost.pairs).toHaveLength(5);
    expect(lost.removal).toEqual({ id: 'qa-shuttle', busy: false, failed: 'lost' });
    expect(removed(lost).pairs).toHaveLength(4);
    expect(removed(lost).said).toBe('removed');
  });

  it('keeps every pair and only reads once a removal or an edit is refused for the role', () => {
    const refusals = [removed(ANSWER_STATES.removeLosesRole), saved(ANSWER_STATES.editLosesRole)];

    expect(roleLost(ANSWER_STATES.removeLosesRole)).toBe(false);
    for (const now of refusals) {
      expect(roleLost(now)).toBe(true);
      expect(now.canChange).toBe(false);
      expect(now.pairs).toEqual(ANSWER_STATES.listAlike.pairs);
    }
  });

  it('still saves an edit when the event is full', () => {
    const { pairs } = ANSWER_STATES.five;
    const draft = { ...ANSWER_STATES.edit.draft!, id: pairs[1]!.id, question: 'Is there a code?' };
    const now = saved({ ...ANSWER_STATES.five, draft });

    expect(now.pairs[1]?.question).toBe('Is there a code?');
    expect(now.said).toBe('saved');
  });

  it('shows the list first when the event is known to be full, and the form when it is not', () => {
    const full = shownToAll(ANSWER_STATES.showFull, 'At six.');

    expect(full.open && full.draft == null && isFull(full)).toBe(true);
    expect(full.waiting).toEqual({ kind: 'reply', answer: 'At six.' });
    expect(shownToAll(ANSWER_STATES.showUnknown, 'At six.').draft?.answer).toBe('At six.');
  });

  it('asks for the whole question by its removal, with no dots in the spoken name', () => {
    expect(wordsIn('fr-FR').removeOne('À quelle heure ?')).toBe('Retirer\u00a0: À quelle heure ?');
    expect(wordsIn('es').role).toContain('Su rol');
    expect(wordsIn('de').remove).toBe('Remove');
  });
});
