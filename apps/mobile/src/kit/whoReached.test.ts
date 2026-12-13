import type { GuestMessageDelivery, GuestMessageDetails, TrySmsCheck } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { type WhoCan, showHead, sumLine, trySmsWords, whoView } from './whoReached.ts';

const t = ((key: string, values: Record<string, unknown> = {}) =>
  [key, ...Object.values(values).filter((value) => value != null)].join(
    ' ',
  )) as unknown as TFunction;

const line = (
  guestId: string,
  name: string,
  more: Partial<GuestMessageDelivery> = {},
): GuestMessageDelivery => ({
  guestId,
  name,
  channel: 'email',
  state: 'delivered',
  reason: null,
  code: null,
  at: '2026-12-01T09:41:00Z',
  ...more,
});

const deliveries: GuestMessageDelivery[] = [
  line('ada', 'Ada Obi', { state: 'bounced', address: 'ada@exmaple.com', code: '5.1.1' }),
  line('ada', 'Ada Obi', { channel: 'sms', state: 'delivered', at: null }),
  line('ben', 'Ben Eze', { state: 'not_sent', reason: 'no_address', at: null }),
  line('ben', 'Ben Eze', { channel: 'sms', state: 'not_sent', reason: 'no_address', at: null }),
  line('cy', 'Cy Ade', { state: 'bounced', address: 'cy@exmaple.com' }),
  line('dee', 'Dee Ola'),
  line('eke', 'Eke Udo', { state: 'queued', at: null }),
];

const message = (
  more: Partial<Pick<GuestMessageDetails, 'told' | 'textable' | 'updated'>> = {},
): Pick<GuestMessageDetails, 'deliveries' | 'told' | 'textable' | 'updated'> => ({
  deliveries,
  told: {},
  textable: ['cy'],
  updated: {},
  ...more,
});

const NOW = Date.parse('2026-12-01T10:00:00Z');
const viewOf = (can: WhoCan, more: Parameters<typeof message>[0] = {}) =>
  whoView(t, message(more), { picked: 'everyone', now: NOW, can, when: String });
const actionsOf = (can: WhoCan, more: Parameters<typeof message>[0] = {}) =>
  Object.fromEntries(
    viewOf(can, more).sections.flatMap(({ people }) =>
      people.map((person) => [person.guestId, person.actions]),
    ),
  );

const EVERYTHING: WhoCan = { manages: true, addresses: true };

describe('Who it reached: what a member may do on each row (sc-3966)', () => {
  it('gives messages.read alone every row and no action', () => {
    const view = viewOf({ manages: false, addresses: false });

    expect(view.sections.flatMap(({ people }) => people.map(({ name }) => name))).toEqual(
      expect.arrayContaining(['Ada Obi', 'Ben Eze', 'Cy Ade', 'Dee Ola', 'Eke Udo']),
    );
    expect(view.sections.flatMap(({ people }) => people.flatMap(({ actions }) => actions))).toEqual(
      [],
    );
    expect(view.resend).toBe(0);
  });

  it('offers the fixes to guests.manage alone, and nothing that sends or marks', () => {
    expect(actionsOf({ manages: false, addresses: true })).toMatchObject({
      ben: ['addEmail', 'addPhone'],
      cy: ['fixEmail'],
      dee: [],
      eke: [],
    });
  });

  it('offers Try SMS instead to a textable guest and Mark as told in person to messages.manage', () => {
    expect(actionsOf({ manages: true, addresses: false })).toMatchObject({
      ben: ['markTold'],
      cy: ['trySms', 'markTold'],
      dee: [],
    });
    expect(actionsOf(EVERYTHING)).toMatchObject({
      ben: ['addEmail', 'addPhone', 'markTold'],
      cy: ['trySms', 'fixEmail', 'markTold'],
    });
  });

  it('reads a guest the text reached as reached, with no fix for the email that bounced', () => {
    expect(actionsOf(EVERYTHING).ada).toEqual([]);
  });

  it('drops a fix already made since the message went, and says so on the row', () => {
    const view = viewOf(EVERYTHING, { updated: { cy: ['emailChanged'], ben: ['phoneAdded'] } });
    const person = (id: string) =>
      view.sections.flatMap(({ people }) => people).find(({ guestId }) => guestId === id);

    expect(person('cy')?.actions).toEqual(['trySms', 'markTold']);
    expect(person('cy')?.updated).toEqual(['emailChanged']);
    expect(person('ben')?.actions).toEqual(['addEmail', 'markTold']);
    expect(person('cy')?.email).toEqual({ address: 'cy@exmaple.com', bounced: true });
  });

  it('gives a guest marked as told Undo for messages.manage, and who marked them', () => {
    const told = { cy: { by: 'Tolu', at: '2026-12-01T09:50:00Z' } };

    expect(actionsOf(EVERYTHING, { told }).cy).toEqual(['undoTold']);
    expect(actionsOf({ manages: false, addresses: true }, { told }).cy).toEqual([]);
    expect(
      viewOf(EVERYTHING, { told })
        .sections.flatMap(({ people }) => people)
        .find(({ guestId }) => guestId === 'cy')?.told,
    ).toEqual(told.cy);
  });
});

describe('Who it reached: the sum, the Filter and Resend to the {n} not reached (sc-3966)', () => {
  it('counts the not reached but those still on their way for Resend', () => {
    const view = viewOf(EVERYTHING);

    expect(view.reached).toBe(2);
    expect(view.of).toBe(5);
    expect(view.resend).toBe(2);
    expect(viewOf({ manages: false, addresses: true }).resend).toBe(0);
  });

  it('opens on Not reached while anyone is, and on Everyone once all are reached', () => {
    const opened = whoView(t, message(), {
      picked: null,
      now: NOW,
      can: EVERYTHING,
      when: String,
    });

    expect(opened.show).toBe('notReached');
    expect(showHead(t, opened, 'en')).toBe('eventMessages.notReached 3');
    expect(opened.sections.flatMap(({ people }) => people.map(({ guestId }) => guestId))).toEqual(
      expect.not.arrayContaining(['ada', 'dee']),
    );

    const all = whoView(
      t,
      { ...message(), deliveries: [line('dee', 'Dee Ola')] },
      { picked: null, now: NOW, can: EVERYTHING, when: String },
    );

    expect(all.show).toBe('everyone');
  });

  it('counts each not-reached group under the sum', () => {
    expect(sumLine(t, viewOf(EVERYTHING))).toContain('eventMessages.who.bouncedCount 1');
  });
});

describe('Try SMS instead, checked before it sends (sc-3966)', () => {
  const check: TrySmsCheck = {
    people: 1,
    channels: { email: 0, sms: 1, whatsapp: 0 },
    sms: { parts: 2, unicode: false, characters: 180 },
    credits: { used: 2, after: 98 },
    textsWaiting: 0,
    textsHeld: 0,
    rates: 'r1',
  } as unknown as TrySmsCheck;

  it('counts the text and the credits it uses', () => {
    expect(trySmsWords(t, check, 'en')).toEqual({
      count:
        'eventMessages.sms · eventMessages.smsParts 2 · GSM-7 · eventMessages.smsCharacters 180',
      uses: 'eventMessages.who.textUses 2 eventMessages.creditsAfter 98',
      quiet: null,
      waits: null,
    });
  });

  it('says a text held for credits waits, and one in quiet hours goes at nine', () => {
    const words = trySmsWords(t, { ...check, textsHeld: 1, textsWaiting: 1 }, 'en');

    expect(words.uses).toBe('eventMessages.who.textUses 2');
    expect(words.waits).toBe('eventMessages.smsHeld 1');
    expect(words.quiet).toBe('eventMessages.who.textWaitsUntil 09:00');
  });
});
