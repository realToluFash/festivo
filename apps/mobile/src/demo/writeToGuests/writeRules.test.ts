import { describe, expect, it } from 'vitest';

import {
  type Channel,
  type Person,
  type Reason,
  type To,
  EVERYONE,
  STANDINGS,
  audienceOf,
  checkOf,
  chosenAlone,
  examplesOf,
  excludedFrom,
  found,
  invitationReach,
  namesShown,
  planOf,
  presetCounts,
  previewOf,
  sameTo,
  toggled,
  totalsOf,
  withCondition,
  withoutCondition,
} from './writeRules.ts';
import {
  ADDED,
  BALANCE,
  CHOSEN,
  MISSED_INVITATION,
  NAMED_FIRST,
  SAVED,
  WALK_IN,
  byName,
} from './writeSample.ts';

const EVENT = byName(ADDED);
const COMING: To = { kind: 'preset', preset: 'coming' };
const BRIDE: To = {
  kind: 'filter',
  conditions: [{ type: 'inGroup', groupId: 'bride' }, { type: 'hasMobile' }],
};
const audience = (to: To) => audienceOf(EVENT, to, SAVED);
const check = (to: To, channels: readonly Channel[], balance = BALANCE) =>
  checkOf(audience(to), channels, balance, ADDED);
const someone = (part: Partial<Person>): Person => ({
  id: part.name ?? 'one',
  name: 'One',
  standing: 'coming',
  group: null,
  email: null,
  emailStopped: false,
  mobile: false,
  whatsApp: false,
  greetAs: null,
  language: 'en',
  companions: 0,
  walkIn: false,
  ...part,
});
const reasons = (left: ReturnType<typeof planOf>['pageOnly']) =>
  left.map(({ person, reasons: why }) => [person.name, ...why]);

describe('the event', () => {
  it('has 105 guests and 148 people, four of the guests not yet invited', () => {
    expect(totalsOf(EVENT)).toEqual({ guests: 105, people: 148, notYetInvited: 4 });
    expect(new Set(EVENT.map((person) => person.id)).size).toBe(105);
  });

  it('counts All guests and its five parts', () => {
    expect(presetCounts(EVENT)).toEqual({
      all: 105,
      coming: 64,
      maybe: 9,
      notComing: 7,
      noReply: 21,
      notYetInvited: 4,
    });
  });

  it('counts a walk-in in the totals and never in an audience', () => {
    expect(totalsOf(WALK_IN)).toMatchObject({ guests: 5, people: 6 });
    expect(presetCounts(WALK_IN)).toEqual({
      all: 4,
      coming: 1,
      maybe: 1,
      notComing: 1,
      noReply: 1,
      notYetInvited: 0,
    });
    const walkIn = WALK_IN.find((person) => person.walkIn);

    expect(audienceOf(WALK_IN, { kind: 'chosen', ids: [walkIn?.id ?? ''] }, [])).toEqual([]);
    expect(
      audienceOf(WALK_IN, { kind: 'filter', conditions: [{ type: 'coming' }] }, []),
    ).toHaveLength(1);
  });

  it('counts the invitation from the guests it went to', () => {
    expect(invitationReach(EVENT, MISSED_INVITATION)).toEqual({ count: 99, total: 101 });
    expect(invitationReach(WALK_IN, MISSED_INVITATION)).toEqual({ count: 4, total: 4 });
  });
});

describe('who it goes to', () => {
  it('takes a guest who meets every condition', () => {
    expect(audience(BRIDE)).toHaveLength(31);
    expect(audience({ kind: 'saved', id: 'evening' }).length).toBeGreaterThan(0);
  });

  it('takes nobody with no condition, a saved audience that has gone, or nobody ticked', () => {
    expect(audience({ kind: 'filter', conditions: [] })).toEqual([]);
    expect(audience({ kind: 'saved', id: 'gone' })).toEqual([]);
    expect(audience({ kind: 'chosen', ids: [] })).toEqual([]);
  });

  it('is one guest by name only where that guest was ticked and nobody else, by id', () => {
    const [here, twin, other] = [
      someone({ id: 'a', name: 'Ada Obi' }),
      someone({ id: 'b', name: 'Ada Obi' }),
      someone({ id: 'c', name: 'Uche Obi', standing: 'maybe' }),
    ];
    const alone = (to: To) =>
      chosenAlone([here, twin, other, { ...other, id: 'd', walkIn: true }], to);

    expect(alone({ kind: 'chosen', ids: ['a'] })).toBe(here);
    expect(alone({ kind: 'chosen', ids: ['b'] })).toBe(twin);
    expect(alone({ kind: 'chosen', ids: ['b', 'b'] })).toBe(twin);
    for (const to of [
      { kind: 'chosen', ids: ['a', 'b'] },
      { kind: 'chosen', ids: ['a', 'gone'] },
      { kind: 'chosen', ids: ['gone'] },
      { kind: 'chosen', ids: ['d'] },
      { kind: 'chosen', ids: [] },
      { kind: 'preset', preset: 'maybe' },
      { kind: 'filter', conditions: [{ type: 'notSure' }] },
    ] as const satisfies readonly To[])
      expect(alone(to)).toBeNull();
  });

  it('keeps every condition, in the order they were added', () => {
    const group = { type: 'inGroup', groupId: 'bride' } as const;
    const two = withCondition(withCondition([], { type: 'hasMobile' }), group);

    expect(two).toEqual([{ type: 'hasMobile' }, group]);
    expect(withCondition(two, { type: 'hasMobile' })).toBe(two);
    expect(withoutCondition(two, { type: 'hasMobile' })).toEqual([group]);
  });

  it('tells one choice from another of the same size', () => {
    expect(sameTo(COMING, { kind: 'preset', preset: 'coming' })).toBe(true);
    expect(sameTo(COMING, EVERYONE)).toBe(false);
    expect(sameTo({ kind: 'chosen', ids: ['a', 'b'] }, { kind: 'chosen', ids: ['b', 'a'] })).toBe(
      true,
    );
    expect(sameTo({ kind: 'chosen', ids: ['a'] }, { kind: 'chosen', ids: ['b'] })).toBe(false);
  });

  it('finds by name or address and keeps the ticks a search hides', () => {
    const shown = found(EVENT, 'Bello');

    expect(shown.map((person) => person.name)).toEqual(['Alhaji Musa Bello', 'Zainab Bello']);
    expect(toggled(CHOSEN, shown[1]?.id ?? '')).toEqual([...CHOSEN, 'zainab-bello']);
    expect(toggled(CHOSEN, shown[0]?.id ?? '')).toEqual(CHOSEN.slice(0, 2));
  });

  it('lists the guests to choose from as the boards do', () => {
    expect(EVENT.slice(0, 10).map((person) => person.name)).toEqual([
      'Abena Owusu',
      'Abimbola Lawal',
      'Abiodun Salako',
      'Adaora Nnamdi',
      'Adebayo Ogunlesi',
      'Alhaji Musa Bello',
      'Amaka Eze',
      'Amara Okafor',
      'André Moreau',
      'Anjali Mehta',
    ]);
  });
});

describe('the planned notices', () => {
  it.each<[readonly Channel[], number, number, number, number]>([
    [['email'], 63, 0, 0, 1],
    [['sms'], 0, 58, 0, 6],
    [['whatsapp'], 0, 0, 23, 41],
    [['sms', 'whatsapp'], 0, 35, 23, 6],
    [['email', 'sms'], 63, 58, 0, 1],
    [['email', 'sms', 'whatsapp'], 63, 35, 23, 1],
    [[], 0, 0, 0, 64],
  ])('plans %j for the 64 who are coming', (channels, email, sms, whatsapp, pageOnly) => {
    const plan = planOf(audience(COMING), channels);

    expect([
      plan.email.length,
      plan.sms.length,
      plan.whatsapp.length,
      plan.pageOnly.length,
    ]).toEqual([email, sms, whatsapp, pageOnly]);
  });

  it('says WhatsApp stands in for SMS only when both are ticked', () => {
    expect(planOf(audience(COMING), ['sms', 'whatsapp']).insteadOfSms).toBe(23);
    expect(planOf(audience(COMING), ['email', 'whatsapp']).insteadOfSms).toBe(0);
  });

  it('counts why a paid channel plans fewer', () => {
    expect(excludedFrom(audience(COMING), ['email', 'sms'])).toEqual({ noMobile: 6, notAgreed: 0 });
    expect(excludedFrom(audience(COMING), ['whatsapp'])).toEqual({ noMobile: 6, notAgreed: 35 });
    expect(excludedFrom(audience(COMING), ['sms', 'whatsapp'])).toEqual({
      noMobile: 6,
      notAgreed: 0,
    });
    expect(excludedFrom(audience(COMING), ['email'])).toEqual({ noMobile: 0, notAgreed: 0 });
  });

  it('gives the reason the ticked channels leave a guest out', () => {
    const left = (channels: readonly Channel[]) =>
      reasons(examplesOf(planOf(audience(COMING), channels).pageOnly, NAMED_FIRST));

    expect(left(['email'])).toEqual([['Jide Akintola', 'noEmail']]);
    expect(left(['sms'])).toEqual([
      ['Isabel Carvalho', 'noMobile'],
      ['Jide Akintola', 'noMobile'],
    ]);
    expect(left(['whatsapp'])).toEqual([
      ['Isabel Carvalho', 'noMobile'],
      ['Laila Rahman', 'notAgreed'],
    ]);
    expect(left(['email', 'sms', 'whatsapp'])).toEqual([['Jide Akintola', 'noEmailOrPhone']]);
  });

  it('names two, then everyone on See all', () => {
    const left = planOf(audience(COMING), ['sms']).pageOnly;

    expect(namesShown(left, false, NAMED_FIRST)).toHaveLength(2);
    expect(namesShown(left, true, NAMED_FIRST)).toHaveLength(6);
  });

  it('counts two guests with one address as two, and a stopped address as page only', () => {
    const five = [
      someone({ name: 'A', email: 'shared@example.com' }),
      someone({ name: 'B', email: 'shared@example.com' }),
      someone({ name: 'C', email: 'c@example.com' }),
      someone({ name: 'D' }),
      someone({ name: 'E', email: 'e@example.com', emailStopped: true }),
    ];
    const plan = planOf(five, ['email']);

    expect(plan.email).toHaveLength(3);
    expect(reasons(plan.pageOnly)).toEqual([
      ['D', 'noEmail'],
      ['E', 'emailStopped'],
    ]);
  });
});

describe('five guests with mixed ways to reach them', () => {
  const five = [
    someone({ name: 'A', email: 'a@example.com', mobile: true }),
    someone({ name: 'B', email: 'b@example.com', mobile: true, whatsApp: true }),
    someone({ name: 'C', mobile: true }),
    someone({ name: 'D', mobile: true, whatsApp: true }),
    someone({ name: 'E' }),
  ];
  const all: readonly Channel[] = ['email', 'sms', 'whatsapp'];

  it('plans two of each and one page only', () => {
    const plan = planOf(five, all);

    expect([plan.email.length, plan.sms.length, plan.whatsapp.length]).toEqual([2, 2, 2]);
    expect(plan.pageOnly).toHaveLength(1);
  });

  it('holds two SMS and two WhatsApp with no credits, and email still goes', () => {
    const { smsWaits, whatsAppWaits, nobodyYet, emailGoes, people } = checkOf(five, all, 0, five);

    expect({ smsWaits, whatsAppWaits, nobodyYet, emailGoes, people }).toEqual({
      smsWaits: 2,
      whatsAppWaits: 2,
      nobodyYet: false,
      emailGoes: true,
      people: 5,
    });
  });
});

describe('the credits', () => {
  it('has 17 of 23 WhatsApp waiting with six credits', () => {
    const { coverage, whatsAppWaits, nobodyYet, without } = check(COMING, ['whatsapp']);

    expect([coverage.used, whatsAppWaits, nobodyYet]).toEqual([6, 17, false]);
    expect(without).toBeNull();
  });

  it('tries each guest in the order they were added, whichever channel is theirs', () => {
    const { coverage, smsWaits, whatsAppWaits, without } = check(COMING, [
      'email',
      'sms',
      'whatsapp',
    ]);

    expect(coverage.goes.map(({ person, channel }) => [person.name, channel])).toEqual([
      ['Amara Okafor', 'sms'],
      ['Kwame Mensah', 'whatsapp'],
      ['Abena Owusu', 'sms'],
      ['Ifeoma Nwosu', 'sms'],
      ['Adebayo Ogunlesi', 'sms'],
      ['João Almeida', 'whatsapp'],
    ]);
    expect([smsWaits, whatsAppWaits]).toEqual([31, 21]);
    expect(without?.key).toBe('sendByEmailOnly');
  });

  it('leaves a balance only when nothing waits', () => {
    const { coverage, after, smsWaits } = check({ kind: 'chosen', ids: CHOSEN }, ['email', 'sms']);

    expect([coverage.used, after, smsWaits]).toEqual([3, 3, 0]);
  });

  it('says nobody gets a notice yet at no credits, until any notice can go', () => {
    expect(check(COMING, ['sms'], 0)).toMatchObject({ smsWaits: 58, nobodyYet: true });
    expect(check(COMING, ['sms'], 1).nobodyYet).toBe(false);
    expect(check(COMING, ['email', 'sms'], 0).nobodyYet).toBe(false);
    expect(check(COMING, ['email'], 0).nobodyYet).toBe(false);
    expect(check(COMING, [], 0).nobodyYet).toBe(false);

    const noEmail = someone({ mobile: true });
    const held = checkOf([noEmail], ['email', 'sms'], 0, [noEmail]);

    expect([held.nobodyYet, held.emailGoes]).toEqual([true, false]);
  });

  it.each<[readonly Channel[], number, string | undefined]>([
    [['email', 'sms'], 0, 'sendWithoutSms'],
    [['email', 'whatsapp'], 0, 'sendWithoutWhatsApp'],
    [['email', 'sms', 'whatsapp'], 0, 'sendByEmailOnly'],
    [['sms'], 0, undefined],
    [['sms', 'whatsapp'], 0, undefined],
    [['email', 'sms'], 100, undefined],
  ])('offers the way past for %j at %i credits', (channels, balance, key) => {
    expect(check(COMING, channels, balance).without?.key).toBe(key);
  });
});

describe('the preview', () => {
  const jide = EVENT.find((person) => person.name === 'Jide Akintola') ?? someone({});
  const texted = someone({ mobile: true, whatsApp: true });
  const reason = (why: Reason, pageOnly: boolean) => ({ kind: 'reason', reason: why, pageOnly });

  it('shows the email to a guest it can go to', () => {
    expect(previewOf(someone({ email: 'a@example.com' }), ['email', 'sms'])).toEqual({
      kind: 'email',
    });
  });

  it('gives the reason, and Page only when no paid notice is planned', () => {
    expect(previewOf(jide, ['email'])).toEqual(reason('noEmail', true));
    expect(previewOf(texted, ['email', 'whatsapp'])).toEqual(reason('noEmail', false));
    expect(previewOf(someone({ email: 'a@example.com', emailStopped: true }), ['email'])).toEqual(
      reason('emailStopped', true),
    );
  });

  it('has no email card with Email off, and is Page only with no channel', () => {
    expect(previewOf(texted, ['sms'])).toEqual({ kind: 'none' });
    expect(previewOf(jide, ['sms'])).toEqual({ kind: 'pageOnly' });
    expect(previewOf(someone({ email: 'a@example.com' }), [])).toEqual({ kind: 'pageOnly' });
  });
});

it('has the presets in the order the picker lists them', () => {
  expect(STANDINGS).toEqual(['coming', 'maybe', 'notComing', 'noReply', 'notYetInvited']);
});
