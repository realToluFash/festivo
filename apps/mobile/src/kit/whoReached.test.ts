import type { GuestMessageDelivery, GuestMessageDetails, TrySmsCheck } from '@soirely/api-client';
import type { Show } from '@soirely/domain';
import { createInstance, type TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { beforeDeliveryWhen, messageDateTime, reachWhen } from './guestMessages.ts';
import {
  EMPTY_SHOW,
  type WhoCan,
  showHead,
  showWord,
  sumLine,
  trySmsWords,
  whoView,
  withFixEmail,
} from './whoReached.ts';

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
  whoView(t, message(more), { picked: 'everyone', now: NOW, can, when: String, locale: 'en' });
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

describe('the time on a line that arrived (sc-3966, qa #182652)', () => {
  const zone = 'America/New_York';
  const now = new Date('2026-12-16T03:00:00Z');

  it.each([
    ['2026-12-15T20:00:00Z', '15:00'],
    ['2026-12-14T20:00:00Z', 'Dec 14, 15:00'],
  ])('writes %s as %s, the day being the event’s and not UTC’s', (at, words) => {
    expect(reachWhen(at, now, zone, 'en-US')).toBe(words);
  });
});

describe('Who it reached: the sum, the Filter and Resend to the {n} not reached (sc-3966)', () => {
  it.each([
    { before: true, at: '2026-11-30T23:30:00Z', details: ['00:30', 'dee@example.com'] },
    { before: true, at: '2026-11-30T22:30:00Z', details: ['Nov 30', 'dee@example.com'] },
    { before: false, at: '2026-11-30T23:30:00Z', details: ['Dec 1, 00:30'] },
  ])('formats a single-channel Reached row ($before, $at)', ({ before, at, details }) => {
    const zone = 'Africa/Lagos';
    const locale = 'en-US';
    const view = whoView(
      t,
      { ...message(), deliveries: [line('dee', 'Dee Ola', { at, address: 'dee@example.com' })] },
      {
        before,
        picked: 'everyone',
        now: NOW,
        can: EVERYTHING,
        locale,
        when: (at, group) =>
          before && group === 'reached'
            ? beforeDeliveryWhen(at, new Date(NOW), zone, locale)
            : messageDateTime(at, zone, locale),
      },
    );

    expect(view.sections[0]?.people[0]?.lines).toMatchObject([
      { word: 'eventMessages.email · eventMessages.stateDelivered', details },
    ]);
  });

  it('times only a line that arrived, as the demo draws it (qa #182652)', () => {
    const view = whoView(
      t,
      {
        ...message(),
        deliveries: [
          line('ada', 'Ada Obi', { state: 'bounced', code: '5.1.1' }),
          line('sue', 'Sue Ama', { state: 'not_sent', reason: 'unsubscribed' }),
          line('fem', 'Femi Ojo', { state: 'sent', at: '2026-11-29T09:41:00Z' }),
          line('dee', 'Dee Ola'),
        ],
      },
      { picked: 'everyone', now: NOW, can: EVERYTHING, when: () => 'AT', locale: 'en' },
    );
    const details = Object.fromEntries(
      view.sections.flatMap(({ people }) =>
        people.map((person) => [person.guestId, person.lines.flatMap((one) => one.details)]),
      ),
    );

    expect(details.ada).not.toContain('AT');
    expect(details.sue).not.toContain('AT');
    expect(details.fem).not.toContain('AT');
    expect(details.dee).toContain('AT');
  });

  it.each([
    { before: false, reason: 'us_number' },
    { before: true, reason: 'no_whatsapp_consent' },
  ] as const)(
    'separates a missing address from WhatsApp not sent for $reason',
    async ({ before, reason }) => {
      const english = createInstance();
      await english.init({ lng: 'en', resources: { en: { translation: en } } });
      const view = whoView(
        english.t,
        {
          ...message(),
          deliveries: [
            line('ben', 'Ben Eze', { state: 'not_sent', reason: 'no_address', at: null }),
            line('cy', 'Cy Ade', { state: 'not_sent', reason: 'no_address', at: null }),
            line('cy', 'Cy Ade', { channel: 'whatsapp', state: 'not_sent', reason, at: null }),
          ],
        },
        { before, picked: 'everyone', now: NOW, can: EVERYTHING, when: String, locale: 'en' },
      );

      expect(sumLine(english.t, view, 'en')).toBe('1 no email or phone · 1 can’t be told');
      expect(
        view.sections.map(({ group, people }) => [
          showWord(english.t, group),
          people.map(({ guestId }) => guestId),
        ]),
      ).toEqual([
        ['No email or phone', ['ben']],
        ['Can’t be told', ['cy']],
      ]);
      expect(view.items).toEqual(
        expect.arrayContaining([
          { key: 'cant', count: 1 },
          { key: 'cantBeTold', count: 1 },
        ]),
      );
    },
  );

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
      locale: 'en',
    });

    expect(opened.show).toBe('notReached');
    expect(showHead(t, opened, 'en')).toBe('eventMessages.notReached 3');
    expect(opened.sections.flatMap(({ people }) => people.map(({ guestId }) => guestId))).toEqual(
      expect.not.arrayContaining(['ada', 'dee']),
    );

    const all = whoView(
      t,
      { ...message(), deliveries: [line('dee', 'Dee Ola')] },
      { picked: null, now: NOW, can: EVERYTHING, when: String, locale: 'en' },
    );

    expect(all.show).toBe('everyone');
  });

  it('counts cancelled texts under the stop while keeping provider failures separate', () => {
    const view = whoView(
      t,
      {
        ...message(),
        deliveries: [
          line('ada', 'Ada Obi'),
          line('ben', 'Ben Eze', { channel: 'sms', state: 'not_sent', reason: 'messages_stopped' }),
          line('cy', 'Cy Ade', { channel: 'sms', state: 'not_sent', reason: 'failed' }),
        ],
      },
      { picked: 'notReached', now: NOW, can: EVERYTHING, when: String, locale: 'en' },
    );

    expect(view.reached).toBe(1);
    expect(view.of).toBe(3);
    expect(view.resend).toBe(2);
    expect(view.items).toContainEqual({ key: 'stopped', count: 1 });
    expect(view.parts).toContainEqual({ key: 'stopped', mark: 'notsent', held: false, count: 1 });
    expect(view.sections.find(({ group }) => group === 'stopped')?.people[0]).toMatchObject({
      guestId: 'ben',
      actions: ['markTold'],
      lines: [{ word: 'eventMessages.sms · eventMessages.receipt.stopped', mark: 'notsent' }],
    });
    expect(sumLine(t, view, 'en')).toBe(
      'eventMessages.who.failedCount 1 · eventMessages.receipt.stopped · 1',
    );
  });

  it('counts each not-reached group under the sum', () => {
    expect(sumLine(t, viewOf(EVERYTHING), 'en')).toContain('eventMessages.who.bouncedCount 1');
  });
});

describe('Who it reached: the Filter moves only when the host moves it (sc-3966)', () => {
  const ADA = line('ada', 'Ada Obi');
  const BEN_BOUNCED = line('ben', 'Ben Eze', { state: 'bounced' });

  function opened() {
    let kept: Show | null = null;

    return {
      pick: (show: Show) => {
        kept = show;
      },
      see: (deliveries: GuestMessageDelivery[], told: GuestMessageDetails['told'] = {}) => {
        const view = whoView(
          t,
          { deliveries, told, textable: [], updated: {} },
          { picked: kept, now: NOW, can: EVERYTHING, when: String, locale: 'en' },
        );
        kept = view.show;

        return view;
      },
    };
  }

  it('stays on Not reached when the one not reached is marked as told, and after Undo', () => {
    const pane = opened();
    const marked = { ben: { by: 'Tolu', at: '2026-12-01T09:50:00Z' } };

    expect(pane.see([ADA, BEN_BOUNCED]).show).toBe('notReached');

    const told = pane.see([ADA, BEN_BOUNCED], marked);
    expect(told.show).toBe('notReached');
    expect(told.sections).toEqual([]);
    expect(EMPTY_SHOW[told.show]).toBe('eventMessages.who.nobodyLeft');

    expect(pane.see([ADA, BEN_BOUNCED]).show).toBe('notReached');
  });

  it('gives Bounced way to Not reached once its only guest is resent, and keeps it when a bounce comes back', () => {
    const pane = opened();
    const resent = line('ben', 'Ben Eze', { state: 'sent' });

    pane.see([ADA, BEN_BOUNCED]);
    pane.pick('bounced');
    expect(pane.see([ADA, BEN_BOUNCED]).show).toBe('bounced');
    expect(pane.see([ADA, resent]).show).toBe('notReached');

    const bouncedAgain = pane.see([ADA, BEN_BOUNCED]);
    expect(bouncedAgain.show).toBe('notReached');
    expect(bouncedAgain.items.map(({ key }) => key)).toContain('bounced');
  });

  it('gives a group left with nobody way to Everyone once nobody is left not reached', () => {
    const pane = opened();

    pane.see([ADA, BEN_BOUNCED]);
    pane.pick('bounced');
    expect(pane.see([ADA, line('ben', 'Ben Eze')]).show).toBe('everyone');
  });
});

describe('Who it reached: a text waiting out the night, and one not confirmed (sc-3966)', () => {
  const HOUR = 60 * 60 * 1000;
  const linesOf = (delivery: Partial<GuestMessageDelivery>) =>
    whoView(
      t,
      {
        deliveries: [
          line('ada', 'Ada Obi', { state: 'bounced' }),
          line('ada', 'Ada Obi', delivery),
        ],
        told: {},
        textable: [],
        updated: {},
      },
      { picked: 'everyone', now: NOW, can: EVERYTHING, when: String, locale: 'en' },
    )
      .sections.flatMap(({ people }) => people)
      .flatMap(({ lines }) => lines.slice(1))
      .map(({ mark, word, details }) => [mark, word, ...details]);

  it('shows the general stopped reason with no detail on a caught text', () => {
    const lines = linesOf({
      channel: 'sms',
      state: 'not_sent',
      reason: 'messages_stopped',
      held: null,
      waitsForMorning: false,
      at: '2026-11-02T20:40:00Z',
    });

    expect(lines).toEqual([['notsent', 'eventMessages.sms · eventMessages.receipt.stopped']]);
  });

  it.each([
    ['sms', 'eventMessages.sms'],
    ['whatsapp', 'eventMessages.whatsApp'],
  ] as const)(
    'reads a %s waiting for 09:00 as Waiting until 09:00, their time, with the clock mark',
    (channel, word) => {
      expect(linesOf({ channel, state: 'queued', waitsForMorning: true, at: null })).toEqual([
        ['sending', word, 'eventMessages.waitingUntil 09:00'],
      ]);
    },
  );

  it.each([
    ['sms', 'eventMessages.sms'],
    ['whatsapp', 'eventMessages.whatsApp'],
  ] as const)(
    'reads a %s Sent a day ago or more as Delivery not confirmed, with its mark',
    (channel, word) => {
      const at = (ago: number) => new Date(NOW - ago).toISOString();

      expect(linesOf({ channel, state: 'sent', at: at(24 * HOUR) })).toEqual([
        ['unconfirmed', `${word} · eventMessages.stateSent`, 'eventMessages.deliveryNotConfirmed'],
      ]);
      expect(linesOf({ channel, state: 'sent', at: at(30 * HOUR) })[0]?.[0]).toBe('unconfirmed');
      expect(linesOf({ channel, state: 'sent', at: at(23 * HOUR) })).toEqual([
        ['sent', `${word} · eventMessages.stateSent`, at(23 * HOUR)],
      ]);
    },
  );
});

describe('Try SMS instead, checked before it sends (sc-3966)', () => {
  const check: TrySmsCheck = {
    people: 1,
    toldByEmail: 0,
    toldByTexts: 1,
    toldByWhatsApp: 0,
    cantBeTold: [],
    cantBeToldByTexts: [],
    cantBeToldByWhatsApp: [],
    insteadOfTexts: 0,
    sms: { parts: 2, unicode: false, characters: 180 },
    smsCredits: 2,
    credits: { used: 2, after: 98 },
    textsWaiting: 0,
    textsHeld: 0,
    whatsAppWaiting: 0,
    whatsAppHeld: 0,
    peopleWaiting: 0,
    rates: 'r1',
  };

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
    const words = trySmsWords(
      t,
      { ...check, credits: { used: 0, after: 0 }, textsHeld: 1, textsWaiting: 1 },
      'en',
    );

    expect(words.uses).toBe('eventMessages.who.textUses 2');
    expect(words.waits).toBe('eventMessages.smsHeld 1');
    expect(words.quiet).toBe('eventMessages.who.textWaitsUntil 09:00');
  });
});

describe('Who it reached: Fix email address offered again (sc-3966)', () => {
  const refixed = (more: Parameters<typeof message>[0] = {}) =>
    Object.fromEntries(
      whoView(t, message(more), {
        picked: 'everyone',
        now: NOW,
        can: EVERYTHING,
        when: String,
        locale: 'en',
        refix: 'cy',
      }).sections.flatMap(({ people }) => people.map((person) => [person.guestId, person.actions])),
    );

  it('offers it again on a not-reached row whose fixed address Soirely can’t email', () => {
    expect(refixed({ updated: { cy: ['emailChanged'] } }).cy).toEqual([
      'trySms',
      'fixEmail',
      'markTold',
    ]);
  });

  it('gives a row marked as told after the refusal Undo alone', () => {
    expect(
      refixed({
        updated: { cy: ['emailChanged'] },
        told: { cy: { by: 'Ada', at: '2026-12-01T09:50:00Z' } },
      }).cy,
    ).toEqual(['undoTold']);
  });

  it('gives a row Try SMS instead has since reached no action', () => {
    const reached = deliveries.map((delivery) =>
      delivery.guestId === 'cy'
        ? { ...delivery, channel: 'sms' as const, state: 'delivered' }
        : delivery,
    );

    expect(
      Object.fromEntries(
        whoView(
          t,
          { ...message(), deliveries: reached as GuestMessageDelivery[] },
          {
            picked: 'everyone',
            now: NOW,
            can: EVERYTHING,
            when: String,
            locale: 'en',
            refix: 'cy',
          },
        ).sections.flatMap(({ people }) => people.map((p) => [p.guestId, p.actions])),
      ).cy,
    ).toEqual([]);
  });
});

describe('withFixEmail', () => {
  it('offers Fix email address again after Try SMS instead, and once', () => {
    expect(withFixEmail(['trySms', 'markTold'])).toEqual(['trySms', 'fixEmail', 'markTold']);
    expect(withFixEmail(['markTold'])).toEqual(['fixEmail', 'markTold']);
    expect(withFixEmail(['fixEmail', 'markTold'])).toEqual(['fixEmail', 'markTold']);
  });
});

describe('Who it reached: a message sent with no channel ticked (sc-3966, Decided 14 Dec)', () => {
  const untold = [
    { guestId: 'kwame', name: 'Kwame Mensah' },
    { guestId: 'marta', name: 'Marta Silva' },
  ];
  const pageOnly = (
    more: Partial<Pick<GuestMessageDetails, 'deliveries' | 'told' | 'textable'>> = {},
    picked: Show | null = null,
  ) =>
    whoView(
      t,
      { deliveries: [], told: {}, textable: ['kwame'], updated: {}, untold, ...more },
      { picked, now: NOW, can: EVERYTHING, when: String, locale: 'en' },
    );

  it('reads Reached 0 of {m}, each of them On their page only in place of channel lines, with no fix', () => {
    const view = pageOnly();

    expect([view.reached, view.of]).toEqual([0, 2]);
    expect(view.show).toBe('notReached');
    expect(sumLine(t, view, 'en')).toBe('eventMessages.who.pageOnlyCount 2');
    expect(view.items).toContainEqual({ key: 'pageOnly', count: 2 });
    expect(
      view.sections.map(({ group, people }) => [
        group,
        people.map(({ name, lines, actions }) => [
          name,
          lines.map(({ mark, word, details }) => [mark, word, ...details]),
          actions,
        ]),
      ]),
    ).toEqual([
      [
        'pageOnly',
        [
          ['Kwame Mensah', [['none', 'eventMessages.receipt.pageOnly']], ['trySms', 'markTold']],
          ['Marta Silva', [['none', 'eventMessages.receipt.pageOnly']], ['markTold']],
        ],
      ],
    ]);
    expect(view.resend).toBe(2);
  });

  it('moves one of them to In progress with an Email line once a resend by email goes to them', () => {
    const view = pageOnly({
      deliveries: [line('kwame', 'Kwame Mensah', { state: 'queued', at: null })],
    });

    expect(
      view.sections.map(({ group, people }) => [group, people.map(({ name }) => name)]),
    ).toEqual([
      ['inProgress', ['Kwame Mensah']],
      ['pageOnly', ['Marta Silva']],
    ]);
    expect(view.resend).toBe(1);
  });

  it('reads a page-only guest marked as told as Marked as told, with Undo', () => {
    const view = pageOnly(
      { told: { marta: { by: 'Tolu', at: '2026-12-01T09:50:00Z' } } },
      'everyone',
    );
    const marta = view.sections
      .flatMap(({ people }) => people)
      .find(({ guestId }) => guestId === 'marta');

    expect([view.reached, view.of]).toEqual([1, 2]);
    expect(marta?.lines).toEqual([]);
    expect(marta?.actions).toEqual(['undoTold']);
  });
});

describe('the Before you come receipt', () => {
  const email = (id: string) => line(id, id, { state: 'not_sent', reason: 'no_address' });
  const missing = ['Ada', 'Ben', 'Chi'];
  const send = {
    ...message(),
    deliveries: [
      ...Array.from({ length: 9 }, (_, i) => line(String(i), String(i))),
      ...missing.map(email),
    ],
    noEmailGuests: missing,
    textable: missing,
    recoveryGuests: missing,
  };
  const view = (msg: typeof send, sends = true, picked: Show | null = null) =>
    whoView(t, msg, {
      picked,
      before: true,
      sends,
      now: NOW,
      can: { manages: true, addresses: true },
      when: String,
      locale: 'en',
    });
  it('starts on Everyone and offers only the actions available on each row', () => {
    const who = view({ ...send, textable: ['Ada', 'Ben'] });
    expect(who.show).toBe('everyone');
    expect(who.items.map((item) => [item.key, item.count])).toEqual([
      ['everyone', 12],
      ['notReached', 3],
      ['noEmail', 3],
      ['reached', 9],
      ['told', 0],
    ]);
    const rows = who.sections[0]?.people ?? [];
    expect(rows[0]?.actions).toEqual(['trySms', 'addEmail', 'markTold']);
    expect(rows[0]?.lines[0]?.mark).toBe('none');
    expect(rows[2]?.actions).toEqual(['addEmail', 'markTold']);
    expect(who.resend).toBe(3);
    const after = view(send, false);
    expect(after.resend).toBe(0);
    expect(after.sections[0]?.people[0]?.actions).toEqual(['addEmail', 'markTold']);
  });
  it('excludes a guest who declined from the resend count but keeps their receipt', () => {
    const who = view({ ...send, recoveryGuests: ['Ada', 'Ben'], textable: ['Ada', 'Ben'] });
    expect(who.items.find((item) => item.key === 'noEmail')?.count).toBe(3);
    expect(who.resend).toBe(2);
  });

  it('keeps address fixes and in-person marks while Before you come is switched off', () => {
    const who = view({
      ...send,
      recoveryGuests: [],
      textable: [],
      updated: { Ada: ['emailAdded'] },
    });
    expect(who.resend).toBe(0);
    expect(who.sections[0]?.people[0]?.updated).toEqual(['emailAdded']);
    expect(who.sections[0]?.people[0]?.actions).toEqual(['markTold']);
    expect(who.sections[0]?.people[1]?.actions).toEqual(['addEmail', 'markTold']);
    expect(view(send).resend).toBe(3);
  });

  it('offers Fix email address when a bouncing address was skipped', () => {
    const who = view({
      ...send,
      deliveries: [line('Ada', 'Ada', { state: 'not_sent', reason: 'bouncing' })],
      textable: [],
    });
    expect(who.sections[0]?.group).toBe('skipped');
    expect(who.sections[0]?.people[0]?.actions).toEqual(['fixEmail', 'markTold']);
  });

  it.each([
    ['held', 'queued', null, 'heldNoCredits'],
    ['tooLate', 'not_sent', 'too_late', 'tooLateNoCredits'],
  ] as const)('draws the credit explanation under a %s text', (group, state, reason, under) => {
    const who = view(
      {
        ...send,
        noEmailGuests: [],
        textable: [],
        deliveries: [
          email('Ada'),
          line('Ada', 'Ada', { channel: 'sms', state, reason, held: 'credits' }),
        ],
      },
      group !== 'tooLate',
    );
    expect(who.sections[0]?.group).toBe(group);
    expect(sumLine(t, who, 'en')).toBe(`eventMessages.who.${group}Count 1`);
    expect(who.sections[0]?.people[0]?.lines[0]).toMatchObject({
      details: [],
      under: `eventMessages.automatic.${under}`,
    });
    if (group === 'tooLate') {
      expect(who.sections[0]?.people[0]?.lines[0]?.mark).toBe('none');
      expect(who.parts[0]?.mark).toBe('none');
    }
    expect(who.sections[0]?.people[0]?.actions).toEqual(['markTold']);
    expect(who.resend).toBe(0);
  });
  it('returns the filter to Not reached and shows the recovery text beside the missing address', () => {
    const who = view(
      {
        ...send,
        noEmailGuests: [],
        textable: [],
        deliveries: [
          ...send.deliveries,
          ...missing.map((id) => line(id, id, { channel: 'sms', state: 'queued', recovery: true })),
        ],
      },
      true,
      'noEmail',
    );
    expect(who.show).toBe('notReached');
    expect(who.sections[0]?.people[0]?.lines.map((one) => one.channel)).toEqual(['sms', 'email']);
  });
});
