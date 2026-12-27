import type { ResendCheck } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { resendShown } from './resendCheck.ts';

const t = ((key: string, values: Record<string, unknown> = {}) =>
  [key, ...Object.values(values).filter((value) => value != null)].join(
    ' ',
  )) as unknown as TFunction;

const untellable = (guestId: string, name: string): ResendCheck['cantBeTold'][number] => ({
  guestId,
  name,
  reason: 'no_address',
  reasons: [{ channel: 'email', reason: 'no_address' }],
  smsOff: true,
});

const check = (more: Partial<ResendCheck> = {}): ResendCheck => ({
  people: 0,
  of: 2,
  toldByEmail: 0,
  cantBeTold: [untellable('ada', 'Ada Obi'), untellable('ben', 'Ben Eze')],
  toldByTexts: 0,
  cantBeToldByTexts: [],
  textsWaiting: 0,
  textsHeld: 0,
  toldByWhatsApp: 0,
  insteadOfTexts: 0,
  cantBeToldByWhatsApp: [],
  whatsAppWaiting: 0,
  whatsAppHeld: 0,
  peopleWaiting: 0,
  credits: null,
  rates: 'r1',
  leftOutInProgress: 1,
  leftOutHeld: 0,
  notConfirmed: 0,
  ...more,
});

describe('Resend to the {n} not reached, with nobody on the ticked channels to tell (sc-3966)', () => {
  it('reads None of the {n} can be told yet, {n} the people the resend is for', () => {
    const shown = resendShown(t, check());

    expect(shown).toMatchObject({ kind: 'none', head: 'eventMessages.who.noneTellable 2' });
    expect(shown.kind === 'none' && shown.names.map((name) => name.split(' · ')[0])).toEqual([
      'Ada Obi',
      'Ben Eze',
    ]);
  });

  it('with the only channel unticked, still reads None of the {n} and names them all, with no reason', () => {
    const named = (guestId: string, name: string): ResendCheck['cantBeTold'][number] => ({
      guestId,
      name,
      reason: null,
      reasons: [],
      smsOff: false,
    });
    const shown = resendShown(
      t,
      check({
        of: 3,
        cantBeTold: [
          named('ada', 'Ada Obi'),
          named('ben', 'Ben Eze'),
          named('tomas', 'Tomás Ferreira'),
        ],
      }),
    );

    expect(shown).toMatchObject({
      kind: 'none',
      head: 'eventMessages.who.noneTellable 3',
      still: 3,
      names: ['Ada Obi', 'Ben Eze', 'Tomás Ferreira'],
    });
  });

  it('keeps the channel ticks and who it leaves out, and offers no Send and no credits', () => {
    const shown = resendShown(t, check());

    expect(shown).toEqual(
      expect.objectContaining({ kind: 'none', ticks: true, leftOut: { inProgress: 1, held: 0 } }),
    );
    expect(shown).not.toHaveProperty('check');
  });

  it('turns into Send to {n} once a tick finds somebody, SMS ticked say', () => {
    const texts = check({
      people: 2,
      toldByTexts: 2,
      cantBeTold: [],
      credits: { used: 2, after: 98 },
    });
    const shown = resendShown(t, texts);

    expect(shown).toEqual({ kind: 'send', check: texts });
    expect(shown.kind === 'send' && shown.check.people).toBe(2);
  });

  it('has no ticks when Soirely finds nobody left to resend to', () => {
    expect(resendShown(t, 'none')).toMatchObject({ kind: 'none', ticks: false, leftOut: null });
  });

  it('counts while it asks, and says when the ask failed', () => {
    expect(resendShown(t, null)).toEqual({ kind: 'counting' });
    expect(resendShown(t, 'failed')).toEqual({ kind: 'failed' });
  });
});
