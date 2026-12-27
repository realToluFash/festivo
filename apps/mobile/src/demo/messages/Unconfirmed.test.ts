import { describe, expect, it } from 'vitest';

import {
  ANSWER_SECONDS,
  type Messages,
  MESSAGES_STATES,
  draftLine,
  linesUnder,
  reduce,
  startOf,
} from './MessagesModel.ts';
import { FOLLOW_UP } from './MessagesSample.ts';
import { W } from './MessagesWords.ts';
import {
  UNCONFIRMED_SECONDS,
  UNCONFIRMED_STATES,
  UNCONFIRMED_WORDS,
  unconfirmedShown,
} from './Unconfirmed.ts';

function tickTo(m: Messages, ticks: number): Messages {
  let now = m;

  for (let at = 0; at < ticks; at += 1) now = reduce(now, { type: 'tick' });

  return now;
}

const shownOf = (m: Messages) => {
  const draft = m.draft;
  if (draft == null) throw new Error('no draft');

  return draft;
};

describe('a follow-up whose Cancel the app cannot yet confirm (sc-185392)', () => {
  it('ends the states with its six', () => {
    expect(MESSAGES_STATES.slice(-6)).toEqual([...UNCONFIRMED_STATES]);
  });

  it('holds at Sending in 1… with Cancel pressed, then shows the status once the wait runs out', () => {
    const held = startOf('unconfirmedCancelled', false);

    expect(shownOf(held)).toMatchObject({
      step: 'countdown',
      seconds: 1,
      answerIn: ANSWER_SECONDS,
    });
    expect(unconfirmedShown(shownOf(held))).toBe(false);

    const unsure = shownOf(tickTo(held, ANSWER_SECONDS));

    expect(unconfirmedShown(unsure)).toBe(true);
    expect(linesUnder(unsure, true)).toEqual([
      { kind: 'unconfirmed', status: expect.objectContaining({ language: 'en' }) },
    ]);
    expect(unsure.cancelled).toBe(false);
    expect(unsure.body).toBe(FOLLOW_UP);
  });

  it('makes no claim while unconfirmed: not sending, not sent, no Cancel, nothing restored', () => {
    const m = tickTo(startOf('unconfirmedWent', false), ANSWER_SECONDS);
    const unsure = shownOf(m);

    expect(unsure.step).toBe('countdown');
    expect(unsure.notCancelled).toBeUndefined();
    expect(linesUnder(unsure, true).map((line) => line.kind)).toEqual(['unconfirmed']);
    expect(shownOf(reduce(m, { type: 'cancelCountdown' }))).toEqual(unsure);
    expect(draftLine(unsure, m.thread)).toContain(UNCONFIRMED_WORDS.en);
  });

  it('gives way to the cancelled banner with the words back once, after a late 204 or a reread', () => {
    for (const state of ['unconfirmedCancelled', 'unconfirmedReread'] as const) {
      const settled = tickTo(startOf(state, false), ANSWER_SECONDS + UNCONFIRMED_SECONDS);

      expect(shownOf(settled)).toMatchObject({ step: 'write', cancelled: true, body: FOLLOW_UP });
      expect(shownOf(settled).unconfirmed).toBeUndefined();
      expect(tickTo(settled, 5).draft).toEqual(settled.draft);
      expect(settled.thread?.earlier).toHaveLength(1);
    }
  });

  it('gives way to It went, sent, the words not restored, once the app can confirm it went', () => {
    const went = shownOf(
      tickTo(startOf('unconfirmedWent', false), ANSWER_SECONDS + UNCONFIRMED_SECONDS),
    );

    expect(went).toMatchObject({ step: 'sent', cancelled: false, notCancelled: 'went' });
    expect(linesUnder(went, true)).toEqual([{ kind: 'notCancelled', line: 'went' }]);
    expect(W.notCancelledWent).toBe('Not cancelled. It went before your Cancel reached Soirely.');
  });

  it('shows the approved status in Spanish, French and Portuguese, and stays there', () => {
    for (const [state, language] of [
      ['unconfirmedEs', 'es'],
      ['unconfirmedFr', 'fr'],
      ['unconfirmedPt', 'pt'],
    ] as const) {
      const m = startOf(state, false);

      expect(linesUnder(shownOf(m), true)).toEqual([
        { kind: 'unconfirmed', status: expect.objectContaining({ language }) },
      ]);
      expect(tickTo(m, 20).draft).toEqual(m.draft);
    }
    expect(UNCONFIRMED_WORDS.pt).toBe(
      'Ainda não é possível confirmar se a mensagem foi cancelada.',
    );
  });

  it('puts the same status in the Messages list row, after that language’s Follow-up', () => {
    for (const [state, row] of [
      ['unconfirmedEs', `Seguimiento · ${UNCONFIRMED_WORDS.es}`],
      ['unconfirmedFr', `Suivi · ${UNCONFIRMED_WORDS.fr}`],
      ['unconfirmedPt', `Seguimento · ${UNCONFIRMED_WORDS.pt}`],
    ] as const) {
      const m = startOf(state, false);

      expect(draftLine(shownOf(m), m.thread)).toBe(row);
    }
    const m = tickTo(startOf('unconfirmedCancelled', false), ANSWER_SECONDS);

    expect(draftLine(shownOf(m), m.thread)).toBe(`Follow-up · ${UNCONFIRMED_WORDS.en}`);
  });
});
