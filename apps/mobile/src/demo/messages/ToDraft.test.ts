import { describe, expect, it } from 'vitest';

import {
  type Action,
  type Messages,
  blankDraft,
  checkOf,
  draftChip,
  reduce,
  startOf,
} from './MessagesModel.ts';
import { TO_FIGURES } from './MessagesSample.ts';
import { TO_STATES, chosenAudience } from './ToAudience.ts';
import { PICKABLE } from './ToSample.ts';
import { TW } from './ToWords.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const write = () => run(startOf('write', false), { type: 'picking', open: true });

describe('To on the draft (sc-31556)', () => {
  it('sends All guests, Coming and Hasn’t replied by the figures they sent by before', () => {
    for (const to of ['all', 'coming', 'notReplied'] as const) {
      const m = run(write(), {
        type: 'audience',
        audience: to === 'all' ? { kind: 'all' } : { kind: 'who', conditions: [to], pick: to },
      });

      expect(m.draft?.to).toBe(to);
      expect(checkOf(m.draft ?? blankDraft()).count).toBe(TO_FIGURES[to].count);
    }
  });

  it('keeps To open while a pick changes, and the chip follows it', () => {
    const m = run(write(), {
      type: 'audience',
      audience: { kind: 'who', conditions: ['coming', 'hasMobile'], pick: 'coming' },
    });

    expect(m.picking).toBe(true);
    expect(draftChip(m.draft ?? blankDraft())).toBe('Guests who… · 31 guests');
    expect(checkOf(m.draft ?? blankDraft()).count).toBe(31);
  });

  it('counts the check from the guests chosen', () => {
    const ids = PICKABLE.slice(0, 3).map((one) => one.id);
    const m = run(write(), { type: 'audience', audience: chosenAudience(ids) });

    expect(checkOf(m.draft ?? blankDraft()).count).toBe(3);
    expect(draftChip(m.draft ?? blankDraft())).toBe('Choose guests · 3');
  });

  it('refuses Send with nobody chosen beside To, and with no condition above Send', () => {
    const none = run(write(), { type: 'audience', audience: chosenAudience([]) }, { type: 'send' });
    const empty = run(
      write(),
      { type: 'audience', audience: { kind: 'who', conditions: [], pick: 'who' } },
      { type: 'send' },
    );

    expect(none.draft?.step).toBe('write');
    expect(none.draft?.toRefused).toEqual({ words: TW.chooseOne, at: 'to' });
    expect(empty.draft?.toRefused).toEqual({ words: TW.noCondition, at: 'send' });
  });

  it('clears the refusal once To changes', () => {
    const m = run(
      write(),
      { type: 'audience', audience: chosenAudience([]) },
      { type: 'send' },
      { type: 'audience', audience: { kind: 'all' } },
    );

    expect(m.draft?.toRefused).toBeUndefined();
  });

  it('names the audience just saved on the chip', () => {
    expect(draftChip(startOf('saved', true).draft ?? blankDraft())).toBe(
      'Reminder: Family, no reply · 6 guests',
    );
  });

  it('opens each state on the message being written', () => {
    for (const state of ['to', ...TO_STATES] as const) {
      const m = startOf(state, false);

      expect(m.open).toEqual({ kind: 'draft' });
      expect(m.draft?.audience).toBeDefined();
    }
    expect(startOf('chooseNone', false).picking).toBe(false);
    expect(startOf('whoDeletedSend', false).draft?.toRefused?.at).toBe('send');
  });
});
