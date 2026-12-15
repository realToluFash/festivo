import { describe, expect, it } from 'vitest';

import { WHATSAPP_CREDITS } from './AutomaticModel.ts';
import { type Action, type Messages, reduce, resendRefusedOff, startOf } from './MessagesModel.ts';
import type { PersonKey } from './MessagesSample.ts';
import { W } from './MessagesWords.ts';
import {
  type ResendTicks,
  reachViewOf,
  reduceReach,
  resendOf,
  resendSaysOf,
  resendTicksOf,
} from './Reach.ts';
import { offersTrySms } from './TrySms.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduceReach, m);
const viewOf = (m: Messages) => reachViewOf(m, 'before');
const people = (m: Messages) => viewOf(m).groups.flatMap((group) => group.people);
const personOf = (m: Messages, key: PersonKey) => people(m).find((person) => person.key === key);
const groupsOf = (m: Messages) => viewOf(m).groups.map((group) => [group.word, group.count]);
const optionsOf = (m: Messages) => viewOf(m).options.map((option) => [option.word, option.count]);
const linesOf = (m: Messages, key: PersonKey) =>
  personOf(m, key)?.lines.map((line) => [line.word, line.reason].filter(Boolean).join(' · '));

const JOAQUIN = 'before9';
const CHIDI = 'before10';
const MEI = 'before11';
const NO_EMAIL = [JOAQUIN, CHIDI, MEI] as const;

const emailOnly = () => startOf('beforeSentEmailOnly', false);
const texted = (m: Messages, key: PersonKey) =>
  run(m, { type: 'trySms', key }, { type: 'sendBySms', key });

describe('Before you come’s Who it reached has sc-3966’s Filter (sc-172092)', () => {
  it('opens on Everyone, offering No email address just before Reached and no group at zero', () => {
    const m = emailOnly();

    expect(m.open).toEqual({ kind: 'reached', of: 'before' });
    expect(viewOf(m).filterOn).toBe('everyone');
    expect(viewOf(m).head).toBe('Everyone · 12');
    expect(optionsOf(m)).toEqual([
      [W.everyone, 12],
      [W.notReachedWord, 3],
      ['No email address', 3],
      [W.reachedWord, 9],
      [W.markedAsTold, 0],
    ]);
    expect(viewOf(m).title).toBe('Reached 9 of 12');
    expect(viewOf(m).line).toBe('3 with no email address');
  });

  it('opens on its Who it reached from the record’s row too, and goes back to the list', () => {
    const m = reduce(
      { ...emailOnly(), open: null },
      { type: 'open', open: { kind: 'many', key: 'auto' } },
    );

    expect(m.open).toEqual({ kind: 'reached', of: 'before' });
    expect(reduce(m, { type: 'back' }).open).toBeNull();
  });

  it('lists only those guests once an option is chosen', () => {
    const m = run(emailOnly(), { type: 'filter', filter: 'noEmail' });

    expect(viewOf(m).head).toBe('No email address · 3');
    expect(people(m).map((person) => person.name)).toEqual([
      'Chidi Okeke',
      'Joaquín Ruiz',
      'Mei Lin Chen',
    ]);
  });
});

describe('a No email address row offers sc-3966’s actions by its rules (sc-172092)', () => {
  it('offers Try SMS instead, Add an email address and Mark as told in person, never Add a phone number', () => {
    const m = emailOnly();

    for (const key of NO_EMAIL) {
      const person = personOf(m, key);
      expect(person?.trySms).toBe(true);
      expect(person?.fixes).toEqual([W.addEmail, W.toldInPerson]);
      expect(person?.fixes).not.toContain(W.addPhone);
    }
    expect(personOf(m, 'before7')?.fixes).toEqual([]);
  });

  it('does not offer Try SMS instead to a number that has stopped texts', () => {
    const lines = personOf(emailOnly(), JOAQUIN)?.lines ?? [];

    expect(
      offersTrySms({
        group: 'noEmail',
        told: false,
        mobile: { perPart: 14, theirTime: '10:41', stopped: true },
        lines,
      }),
    ).toBe(false);
  });

  it('moves a guest Try SMS instead texts to In progress, their line No email address alone', () => {
    const m = texted(emailOnly(), JOAQUIN);

    expect(groupsOf(m)).toEqual([
      [W.inProgress, 1],
      ['No email address', 2],
      [W.reachedWord, 9],
    ]);
    expect(linesOf(m, JOAQUIN)).toEqual(['SMS · Sent · 09:41', 'No email address']);
    expect(personOf(m, JOAQUIN)?.fixes).toEqual([W.toldInPerson]);
    expect(viewOf(m).line).toBe('1 in progress · 2 with no email address');
  });

  it('waits a text in their quiet hours, Mei Lin Chen at 04:41 in the US', () => {
    expect(linesOf(texted(emailOnly(), MEI), MEI)?.[0]).toBe(
      'SMS · Waiting until 09:00, their time',
    );
  });

  it('switches No email address to Not reached once each of its guests is texted', () => {
    const m = NO_EMAIL.reduce(texted, run(emailOnly(), { type: 'filter', filter: 'noEmail' }));

    expect(viewOf(m).filterOn).toBe('notReached');
    expect(viewOf(m).head).toBe('Not reached · 3');
    expect(optionsOf(m).map(([word]) => word)).not.toContain('No email address');
  });

  it('switches to Everyone once nobody is left not reached', () => {
    const m = run(
      emailOnly(),
      { type: 'filter', filter: 'noEmail' },
      ...NO_EMAIL.map((key): Action => ({ type: 'markTold', key })),
    );

    expect(viewOf(m).filterOn).toBe('everyone');
    expect(viewOf(m).title).toBe('Reached 12 of 12');
  });

  it('counts a mark in Marked as told, and Undo puts them back in their group', () => {
    const marked = run(emailOnly(), { type: 'markTold', key: JOAQUIN });

    expect(viewOf(marked).title).toBe('Reached 10 of 12');
    expect(optionsOf(marked)).toContainEqual([W.markedAsTold, 1]);
    expect(optionsOf(marked)).toContainEqual(['No email address', 2]);
    expect(personOf(marked, JOAQUIN)?.fixes).toEqual([W.undo]);

    const undone = run(marked, { type: 'undoTold', key: JOAQUIN });
    expect(optionsOf(undone)).toContainEqual(['No email address', 3]);
  });

  it('emails an address added since, and the guest counts In progress', () => {
    const m = run(
      emailOnly(),
      { type: 'fixed', key: JOAQUIN, address: 'joaquin@example.com', how: 'addEmail' },
      { type: 'sendAgain', key: JOAQUIN },
    );

    expect(groupsOf(m)[0]).toEqual([W.inProgress, 1]);
    expect(linesOf(m, JOAQUIN)?.[0]).toMatch(/^Email · Sent · \d\d:\d\d · joaquin@example\.com$/u);
  });
});

describe('a Held or too-late row offers Mark as told in person alone (sc-172092)', () => {
  it('offers no Try SMS instead while a channel is Held, and no resend', () => {
    const m = startOf('beforeSentHeld', false);

    expect(groupsOf(m)[0]).toEqual([W.held, 3]);
    for (const key of NO_EMAIL) {
      expect(personOf(m, key)?.trySms).toBe(false);
      expect(personOf(m, key)?.fixes).toEqual([W.toldInPerson]);
    }
    expect(viewOf(m).resend).toBe(0);
  });

  it('offers no Try SMS instead once it went too late, and no resend', () => {
    const m = startOf('beforeSentTooLate', false);

    expect(groupsOf(m)[0]).toEqual([W.tooLate, 3]);
    for (const key of NO_EMAIL) {
      expect(personOf(m, key)?.trySms).toBe(false);
      expect(personOf(m, key)?.fixes).toEqual([W.toldInPerson]);
    }
    expect(viewOf(m).resend).toBe(0);
  });
});

describe('Resend to the 3 not reached (sc-172092)', () => {
  it('opens on Email alone, where none of the 3 can be told yet', () => {
    const m = emailOnly();
    const ticks = resendTicksOf(m, 'before');
    const check = resendOf(m, 'before', ticks);

    expect(viewOf(m).resend).toBe(3);
    expect(ticks).toEqual({ email: true, sms: false, wa: false });
    expect(check.count).toBe(0);
    expect(check.names).toEqual([
      'Chidi Okeke · No email address',
      'Joaquín Ruiz · No email address',
      'Mei Lin Chen · No email address',
    ]);
    expect(resendSaysOf(check, ticks, m.balance).head).toBe('None of the 3 can be told yet');
  });

  it('turns into Send to 3 once SMS is ticked, and texts them', () => {
    const m = emailOnly();
    const ticks = { email: true, sms: true, wa: false };
    const check = resendOf(m, 'before', ticks);

    expect(resendSaysOf(check, ticks, m.balance).go).toBe('Send to 3 people');

    const sent = run(m, { type: 'resending', open: true }, { type: 'resent', ticks });
    expect(sent.open).toEqual({ kind: 'reached', of: 'before' });
    expect(groupsOf(sent)[0]).toEqual([W.inProgress, 3]);
    expect(linesOf(sent, JOAQUIN)).toEqual(['SMS · Sent · 09:41', 'No email address']);
    expect(viewOf(sent).resend).toBe(0);
  });
});

describe('what a resend of Before you come sent (sc-172092)', () => {
  const added = () =>
    run(emailOnly(), {
      type: 'fixed',
      key: JOAQUIN,
      address: 'j@example.com',
      how: 'addEmail',
    });
  const resent = (m: Messages, ticks: ResendTicks) =>
    run(m, { type: 'resending', open: true }, { type: 'resent', ticks });

  it('emails an address added since, and the guest leaves No email address for In progress', () => {
    const sent = resent(added(), { email: true, sms: false, wa: false });

    expect(groupsOf(sent)).toEqual([
      [W.inProgress, 1],
      ['No email address', 2],
      [W.reachedWord, 9],
    ]);
    expect(linesOf(sent, JOAQUIN)).toEqual(['Email · Sent · 09:44 · j@example.com']);
    expect(viewOf(sent).line).toBe('1 in progress · 2 with no email address');
    expect(viewOf(sent).resend).toBe(2);
  });

  it('emails an added address and texts the same guest when both are ticked, taking what the check showed', () => {
    const m = added();
    const ticks = { email: true, sms: true, wa: false };
    const check = resendOf(m, 'before', ticks);
    const sent = resent(m, ticks);

    expect(check.count).toBe(3);
    expect(check.texts).toBe(3);
    expect(m.balance - sent.balance).toBe(check.credits);
    expect(linesOf(sent, JOAQUIN)).toEqual([
      'SMS · Sent · 09:41',
      'Email · Sent · 09:44 · j@example.com',
    ]);
    expect(linesOf(sent, MEI)).toEqual([
      'SMS · Waiting until 09:00, their time',
      'No email address',
    ]);
    expect(groupsOf(sent)[0]).toEqual([W.inProgress, 3]);
  });

  it('tells a guest who agreed to WhatsApp there, at their country’s credits', () => {
    const m = emailOnly();
    const ticks = { email: true, sms: true, wa: true };
    const check = resendOf(m, 'before', ticks);
    const sent = resent(m, ticks);

    expect(check.whatsApps).toBe(1);
    expect(check.texts).toBe(2);
    expect(check.whatsAppCredits).toBe(WHATSAPP_CREDITS.NG);
    expect(m.balance - sent.balance).toBe(check.credits);
    expect(linesOf(sent, CHIDI)?.[0]).toBe('WhatsApp · Sending…');
  });

  it('gives each still left the true reason for each ticked channel', () => {
    const check = resendOf(emailOnly(), 'before', { email: true, sms: false, wa: true });

    expect(check.names.some((line) => line.startsWith('Chidi Okeke'))).toBe(false);
    expect(check.names).toContain('Joaquín Ruiz · No email address · Has not agreed to WhatsApp');
    expect(resendOf(emailOnly(), 'before', { email: false, sms: false, wa: true }).count).toBe(1);
  });
});

describe('the resend check closes before anything else opens (sc-172092)', () => {
  it('closes on Back, back to Who it reached', () => {
    const m = run(emailOnly(), { type: 'resending', open: true }, { type: 'back' });

    expect(m.resending).toBe(false);
    expect(m.open).toEqual({ kind: 'reached', of: 'before' });
  });

  it('closes when another message opens, which does not open on its own check', () => {
    const m = run(
      emailOnly(),
      { type: 'resending', open: true },
      { type: 'open', open: { kind: 'many', key: 'parking' } },
    );

    expect(m.resending).toBe(false);
  });
});

describe('a message a host sends keeps its Who it reached (sc-172092’s regression)', () => {
  it('opens Missing a parking pass on Not reached, with no No email address option', () => {
    const m = reduce(startOf(null, false), {
      type: 'open',
      open: { kind: 'reached', of: 'parking' },
    });
    const view = reachViewOf(m, 'parking');

    expect(view.filterOn).toBe('notReached');
    expect(view.options.map((option) => option.key)).not.toContain('noEmail');
  });
});

describe('Before you come switched off after its send sends nothing from Who it reached (sc-172092)', () => {
  const off = () => startOf('beforeSentOff', false);

  it('offers no resend and no Try SMS instead; Add an email address and Mark as told in person stay', () => {
    const m = off();

    expect(viewOf(m).resend).toBe(0);
    for (const key of NO_EMAIL) {
      expect(personOf(m, key)?.trySms).toBe(false);
      expect(personOf(m, key)?.fixes).toEqual([W.addEmail, W.toldInPerson]);
    }
    expect(run(m, { type: 'trySms', key: JOAQUIN }).trying).toBeFalsy();
  });

  it('reads Updated · not sent yet straight away after Add an email address, with no Send again', () => {
    const m = run(off(), {
      type: 'fixed',
      key: JOAQUIN,
      address: 'joaquin@example.com',
      how: 'addEmail',
    });

    expect(personOf(m, JOAQUIN)?.updated).toBeDefined();
    expect(personOf(m, JOAQUIN)?.offer).toBe(false);
    expect(personOf(m, JOAQUIN)?.fixes).toEqual([W.toldInPerson]);
    const pressed = run(m, { type: 'sendAgain', key: JOAQUIN });
    expect(pressed.again).toEqual(m.again);
  });

  it('refuses a check opened while it was on: closes it, sends and charges nothing', () => {
    const stale = startOf('beforeSentOffStale', false);
    expect(stale.resending).toBe(true);
    const sent = run(stale, { type: 'resent', ticks: { email: true, sms: true, wa: false } });

    expect(sent.resending).toBe(false);
    expect(sent.open).toEqual({ kind: 'reached', of: 'before' });
    expect(sent.balance).toBe(stale.balance);
    expect(sent.texted).toEqual(stale.texted);
    expect(viewOf(sent).resend).toBe(0);
    expect(groupsOf(sent)).toEqual(groupsOf(off()));
    expect(resendRefusedOff(stale)).toBe(true);
    expect(sent.told).toBe(stale.told);
  });

  it('sends again once switched back on', () => {
    expect(viewOf({ ...off(), beforeOff: false }).resend).toBe(3);
    expect(resendRefusedOff({ ...off(), beforeOff: false })).toBe(false);
  });
});
