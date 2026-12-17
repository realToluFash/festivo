import { describe, expect, it } from 'vitest';

import {
  type Action,
  type Messages,
  draftLine,
  reduce,
  resultOf,
  startOf,
} from './MessagesModel.ts';
import type { PersonKey } from './MessagesSample.ts';
import { CHANNEL_WORD, W, say } from './MessagesWords.ts';
import {
  EMPTY_LINE,
  emailBounced,
  isEmail,
  isPhone,
  reachViewOf,
  reduceReach,
  resendOf,
  resendSaysOf,
  resendTicksOf,
} from './Reach.ts';
import { REASON_GROUPS } from './ReasonsSample.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduceReach, m);
const ELEVEN = [
  'tomas',
  'yuki',
  'seun',
  'amaka',
  'priyanka',
  'sophie',
  'lars',
  'fatima',
  'diego',
  'joaquin',
  'mei',
] as const satisfies readonly PersonKey[];
const told = (...keys: readonly PersonKey[]): Action[] =>
  keys.map((key) => ({ type: 'markTold', key }));
const personOf = (m: Messages, key: string) => {
  const view = reachViewOf(m, m.open?.kind === 'reached' ? m.open.of : 'parking');
  return view.groups.flatMap((group) => group.people).find((person) => person.key === key);
};
const groupsOf = (m: Messages) =>
  reachViewOf(m, m.open?.kind === 'reached' ? m.open.of : 'parking').groups.map((group) => [
    group.word,
    group.count,
  ]);

describe('the address checks', () => {
  it('take an email with an @ and a domain', () => {
    expect(isEmail(' joaquin.ruiz@gmail.com ')).toBe(true);
    expect(isEmail('joaquin.ruiz@gmail')).toBe(false);
  });

  it('take a phone number with + and its country code, and seven digits or more', () => {
    expect(isPhone('+46 70 123 45 67')).toBe(true);
    expect(isPhone('070 123 45 67')).toBe(false);
    expect(isPhone('+44 12')).toBe(false);
  });
});

describe('Fix email address', () => {
  it('says which bounced only when the email line reads Bounced', () => {
    const lineOf = (key: string) => {
      const person = REASON_GROUPS.flatMap((group) => group.people).find((one) => one.key === key);
      return person == null ? null : say.wasAddress(person.bounced ?? '', emailBounced(person));
    };

    expect(lineOf('tomas')).toBe('Was tomas.ferreira@gmial.com, which bounced.');
    expect(lineOf('chidi')).toBe('Was chidi.okeke@gmail.com.');
    expect(lineOf('rafael')).toBe('Was rafael.costa@uol.com.br.');
    expect(lineOf('yuki')).toBe('Was yuki.tanaka@icloud.com.');
  });
});

describe('after a fix or an add', () => {
  it('keeps each channel line and adds the action’s own line, for all three', () => {
    const fixed = personOf(startOf('fixed', false), 'tomas');
    expect(fixed?.lines[0]?.word).toBe('Email · Bounced');
    expect(fixed?.updated).toBe(
      'Their email address has changed since. Nothing has been sent to it yet.',
    );
    expect(fixed?.offer).toBe(true);
    expect(resendOf(startOf('fixed', false), 'parking')).toMatchObject({
      n: 11,
      count: 4,
      still: 7,
    });

    expect(personOf(startOf('added', false), 'joaquin')?.updated).toBe(
      'An email address has been added since. Nothing has been sent to it yet.',
    );
    const lars = personOf(startOf('addedPhone', false), 'lars');
    expect(lars?.updated).toBe(
      'A phone number has been added since. Nothing has been sent to it yet.',
    );
    expect(lars?.lines.map((line) => line.reason)).toContain('No phone number');
  });

  it('after Not now hides the offer, keeps the line, brings back the other actions and counts them in the resend', () => {
    const m = startOf('notNow', false);
    const tomas = personOf(m, 'tomas');
    expect(tomas?.offer).toBe(false);
    expect(tomas?.updated).toContain('changed since');
    expect(tomas?.fixes).toEqual(['Add a phone number', 'Mark as told in person']);
    expect(groupsOf(m)).toContainEqual(['Bounced', 3]);
    expect(resendOf(m, 'parking')).toMatchObject({ n: 11, count: 4, still: 7 });
  });

  it('after Send again reads Sent on the new channel and moves them to In progress', () => {
    const sent = run(startOf('addedPhone', false), { type: 'sendAgain', key: 'lars' });
    expect(groupsOf(sent)).toEqual([['Opted out', 3]]);
    const m = run(sent, { type: 'filter', filter: 'notReached' });
    const lars = personOf(m, 'lars');
    expect(lars?.lines[1]).toEqual({
      mark: 'sent',
      word: 'SMS · Sent · 09:44',
      reason: '+46 70 123 45 67',
    });
    expect(lars?.updated).toBeUndefined();
    expect(lars?.fixes).toEqual(['Mark as told in person']);
    expect(groupsOf(m)[0]).toEqual(['In progress', 1]);
    expect(reachViewOf(m, 'parking')).toMatchObject({
      resend: 10,
      status: 'Sent to Lars Johansson.',
    });
  });

  it('opens each added state on the row’s own group, and keeps it after Send again', () => {
    expect(startOf('added', false).filter).toBe('none');
    expect(startOf('addedPhone', false).filter).toBe('optedOut');
    const m = run(startOf('added', false), { type: 'sendAgain', key: 'joaquin' });
    expect(reachViewOf(m, 'parking')).toMatchObject({
      filterOn: 'none',
      head: 'No email or phone · 1',
      status: 'Sent to Joaquín Ruiz.',
    });
  });

  it('keeps a person sent again on one message unsent on another', () => {
    const m = run(
      startOf('fixed', false),
      { type: 'sendAgain', key: 'tomas' },
      { type: 'open', open: { kind: 'reached', of: 'draft' } },
    );
    expect(personOf(m, 'tomas')?.offer).toBe(true);
  });
});

describe('told in person', () => {
  it('is offered on every not-reached row, Bounced and In progress included', () => {
    const rows = (m: Messages, of: 'parking' | 'draft') =>
      reachViewOf(run(m, { type: 'filter', filter: 'notReached' }), of).groups.flatMap(
        (group) => group.people,
      );
    const all = [
      ...rows(startOf('reached', false), 'parking'),
      ...rows(startOf('sentReached', false), 'draft'),
    ];
    expect(all.map((person) => person.name)).toContain('Yuki Tanaka');
    expect(all.filter((person) => !person.fixes.includes('Mark as told in person'))).toEqual([]);

    const bounced = run(startOf('filtered', false), ...told('yuki'));
    expect(reachViewOf(bounced, 'parking')).toMatchObject({
      title: 'Reached 132 of 142',
      head: 'Bounced · 2',
    });
    const kwame = run(startOf('sentReached', false), ...told('kwame'));
    expect(reachViewOf(kwame, 'draft')).toMatchObject({ title: 'Reached 39 of 96 so far' });
  });

  it('counts them reached, lists them under Marked as told with who and when, and Undo puts them back', () => {
    const m = startOf('told', false);
    const view = reachViewOf(m, 'parking');
    expect(view.title).toBe('Reached 132 of 142');
    expect(view.head).toBe('Marked as told · 1');
    expect(view.groups[0]?.people[0]?.lines.at(-1)).toEqual({
      mark: 'delivered',
      word: 'Marked as told by Folake Adeyemi at 09:44',
    });
    expect(view.groups[0]?.people[0]?.fixes).toEqual(['Undo']);
    expect(view.resend).toBe(10);
    expect(resendOf(m, 'parking')).toMatchObject({ count: 2, unconfirmed: 1 });

    const undone = run(
      m,
      { type: 'undoTold', key: 'amaka' },
      { type: 'filter', filter: 'notReached' },
    );
    expect(reachViewOf(undone, 'parking').title).toBe('Reached 131 of 142');
    expect(groupsOf(undone)).toContainEqual(['Not confirmed', 2]);
  });
});

describe('the filter', () => {
  it('offers Everyone, Not reached, each group that has someone, Reached and Marked as told', () => {
    const view = reachViewOf(startOf('filterMenu', false), 'parking');
    expect(view.options.map((option) => [option.word, option.count])).toEqual([
      ['Everyone', 142],
      ['Not reached', 11],
      ['Bounced', 3],
      ['Not confirmed', 2],
      ['Opted out', 4],
      ['No email or phone', 2],
      ['Reached', 131],
      ['Marked as told', 0],
    ]);
  });

  it('shows only the group chosen', () => {
    const m = startOf('filtered', false);
    expect(reachViewOf(m, 'parking').head).toBe('Bounced · 3');
    expect(groupsOf(m)).toEqual([['Bounced', 3]]);
  });

  it('stays where the host put it while the group shown has someone, then gives way to Not reached', () => {
    const one = run(
      startOf('reached', false),
      { type: 'filter', filter: 'notConfirmed' },
      ...told('amaka'),
    );
    expect(reachViewOf(one, 'parking')).toMatchObject({ head: 'Not confirmed · 1', empty: null });

    const none = run(one, ...told('priyanka'));
    expect(reachViewOf(none, 'parking')).toMatchObject({
      filterOn: 'notReached',
      head: 'Not reached · 9',
      empty: null,
    });
    expect(run(none, { type: 'undoTold', key: 'priyanka' }).filter).toBe('notReached');
  });

  it('gives way to Everyone once nobody is left not reached', () => {
    const m = run(startOf('filtered', false), ...told(...ELEVEN.slice(3)));
    expect(m.filter).toBe('bounced');
    expect(run(m, ...told('tomas', 'yuki', 'seun')).filter).toBe('everyone');
  });

  it('says in each filter’s own words that nobody is in it, the heading keeping its 0', () => {
    const m = startOf('filtered', false);
    expect(reachViewOf(run(m, { type: 'filter', filter: 'told' }), 'parking')).toMatchObject({
      head: 'Marked as told · 0',
      empty: 'Nobody is marked as told yet.',
    });
    expect(
      reachViewOf(run(m, ...told(...ELEVEN), { type: 'filter', filter: 'notReached' }), 'parking'),
    ).toMatchObject({ head: 'Not reached · 0', empty: 'Nobody is left to reach.', groups: [] });
    expect(EMPTY_LINE).toEqual({
      notReached: 'Nobody is left to reach.',
      reached: 'Nobody has been reached yet.',
      told: 'Nobody is marked as told yet.',
    });
  });

  it('lists the reached two drawn and counts the rest', () => {
    const view = reachViewOf(
      run(startOf('reached', false), { type: 'filter', filter: 'reached' }),
      'parking',
    );
    expect(view.groups[0]).toMatchObject({ word: 'Reached', count: 131, more: 'and 129 more' });
  });

  it('starts again on its default for another message', () => {
    const m = run(startOf('filtered', false), {
      type: 'open',
      open: { kind: 'reached', of: 'draft' },
    });
    expect(reachViewOf(m, 'draft').filterOn).toBe('everyone');
  });
});

describe('the resend', () => {
  it('leaves out in progress and told, includes the not confirmed, and lists who still can’t be told', () => {
    expect(resendOf(startOf('resend', false), 'parking')).toEqual({
      n: 11,
      count: 3,
      inProgress: 0,
      held: 0,
      unconfirmed: 2,
      still: 8,
      names: [
        'Joaquín Ruiz · No email address · No phone number',
        'Sophie Laurent · Unsubscribed · Stopped texts',
      ],
      texts: 2,
      whatsApps: 0,
      credits: 2,
      whatsAppCredits: 0,
      firstTell: false,
    });
  });

  it('says how many in progress and held it left out, and tells by text those it cannot email', () => {
    const m = startOf('resendLeftOut', false);

    expect(m).toMatchObject({
      open: { kind: 'many', key: 'parking' },
      resending: true,
      balance: 0,
    });
    expect(resendOf(m, 'parking')).toEqual({
      n: 7,
      count: 3,
      inProgress: 1,
      held: 1,
      unconfirmed: 0,
      still: 4,
      names: [
        'Tomás Ferreira · This address doesn’t exist (5.1.1) · No phone number',
        'Diego Herrera · Reported an earlier email as spam · Stopped texts',
      ],
      texts: 3,
      whatsApps: 0,
      credits: 27,
      whatsAppCredits: 0,
      firstTell: false,
    });
  });

  it('opens on the channels the message went on, and on the host’s choice only where the state sets it', () => {
    const emailOnly = { email: true, sms: false, wa: false };
    const reasons = reduce(startOf('reasons', false), { type: 'resending', open: true });
    const opened = resendTicksOf(reasons, 'parking');

    expect(opened).toEqual(emailOnly);
    expect(resendSaysOf(resendOf(reasons, 'parking'), opened, 1500)).toMatchObject({
      head: 'None of the 9 can be told yet',
      ticks: emailOnly,
      credits: null,
      go: null,
    });
    const smsToo = { ...emailOnly, sms: true };
    expect(resendSaysOf(resendOf(reasons, 'parking', smsToo), smsToo, 1500)).toMatchObject({
      head: 'Sending to 5 people cannot be undone.',
      go: 'Send to 5 people',
    });

    expect(resendTicksOf(startOf('resend', false), 'parking')).toEqual({ ...emailOnly, sms: true });
    expect(resendTicksOf(startOf('resendLeftOut', false), 'parking')).toEqual({
      ...emailOnly,
      sms: true,
    });
    const again = [
      { type: 'resending', open: false },
      { type: 'resending', open: true },
    ] as const;
    expect(resendTicksOf(again.reduce(reduce, startOf('resendLeftOut', false)), 'parking')).toEqual(
      emailOnly,
    );
  });

  it('opens a message just sent on its own channels, and on Email when it went on none', () => {
    const m = startOf('resendSent', false);
    const draft = m.draft;
    if (draft == null) throw new Error('resendSent has its message');

    expect(resendTicksOf(m, 'draft')).toEqual(draft.channels);
    const byEmail = { email: true, sms: false, wa: false };
    expect(resendTicksOf({ ...m, draft: { ...draft, channels: byEmail } }, 'draft')).toEqual(
      byEmail,
    );
    expect(
      resendTicksOf(
        { ...m, draft: { ...draft, channels: { email: false, sms: false, wa: false } } },
        'draft',
      ),
    ).toEqual(byEmail);
  });

  it('keeps its ticks when only an unticked channel would reach them, and counts again on a tick', () => {
    const m = startOf('resendLeftOut', false);
    const emailOnly = { email: true, sms: false, wa: false };
    const none = resendOf(m, 'parking', emailOnly);

    expect(none).toMatchObject({ n: 7, count: 0, still: 7, inProgress: 1, held: 1, texts: 0 });
    expect(resendSaysOf(none, emailOnly, 0)).toEqual({
      head: 'None of the 7 can be told yet',
      line: 'Add an email address or a phone number first, or mark them as told in person.',
      ticks: emailOnly,
      notes: [
        'Leaves out one guest whose delivery is still in progress.',
        'Leaves out one guest whose delivery is held for credits.',
      ],
      waits: [],
      credits: null,
      go: null,
      away: 'Back to Who it reached',
    });

    const smsToo = { ...emailOnly, sms: true };
    expect(resendSaysOf(resendOf(m, 'parking', smsToo), smsToo, 0)).toMatchObject({
      head: 'Sending to 3 people cannot be undone.',
      ticks: smsToo,
      waits: ['3 SMS messages will wait for credits.'],
      go: 'Send to 3 people',
      away: 'Change it',
    });
  });

  it('keeps its ticks when no channel would reach them', () => {
    const all = { email: true, sms: true, wa: true };
    const none = resendOf(startOf('resendSent', false), 'draft', all);

    expect(none).toMatchObject({ n: 2, count: 0 });
    expect(resendSaysOf(none, all, 1500)).toMatchObject({
      head: 'None of the 2 can be told yet',
      ticks: all,
      go: null,
      away: 'Back to Who it reached',
    });
  });

  it('at no credits says the WhatsApp messages wait as well as the texts, and texts nobody WhatsApp tells', () => {
    const withWa = { email: true, sms: true, wa: true };
    const check = resendOf(startOf('resendLeftOut', false), 'parking', withWa);

    expect(check).toMatchObject({ count: 3, still: 4, texts: 2, whatsApps: 1 });
    expect(resendSaysOf(check, withWa, 0)).toMatchObject({
      waits: ['2 SMS messages will wait for credits.', '1 WhatsApp message will wait for credits.'],
      credits: null,
    });
    expect(resendSaysOf(check, withWa, 1500).waits).toEqual([]);
  });

  it('tells by WhatsApp alone whoever it reaches', () => {
    const m = startOf('resendLeftOut', false);

    for (const waOnly of [
      { email: true, sms: false, wa: true },
      { email: false, sms: false, wa: true },
    ]) {
      const check = resendOf(m, 'parking', waOnly);

      expect(check).toMatchObject({ n: 7, count: 1, still: 6, texts: 0, whatsApps: 1 });
      expect(resendSaysOf(check, waOnly, 0)).toMatchObject({
        head: 'Sending to 1 person cannot be undone.',
        ticks: waOnly,
        waits: ['1 WhatsApp message will wait for credits.'],
        go: 'Send to 1 person',
      });
    }
  });

  it('still texts someone whose email was fixed, when their mobile has not stopped texts', () => {
    const m = run(
      startOf('reasons', false),
      { type: 'fixed', key: 'yuki', address: 'yuki.tanaka@gmail.com' },
      { type: 'notNowFor', key: 'yuki' },
    );
    const smsOnly = { email: false, sms: true, wa: false };
    const check = resendOf(m, 'parking', smsOnly);

    expect(check).toMatchObject({ count: 5, texts: 5 });
    expect(check.names.join()).not.toContain('Yuki Tanaka');
    expect(resendOf(m, 'parking', { ...smsOnly, email: true })).toMatchObject({
      texts: 5,
      credits: 151,
    });
  });

  it('tells someone given both an email address and a phone number on each, by the ticks', () => {
    const m = run(
      startOf('reasons', false),
      { type: 'fixed', key: 'joaquin', address: 'joaquin.ruiz@gmail.com', how: 'addEmail' },
      { type: 'notNowFor', key: 'joaquin' },
      { type: 'fixed', key: 'joaquin', address: '+34 612 345 678', how: 'addPhone' },
      { type: 'notNowFor', key: 'joaquin' },
    );
    const check = (ticks: { email: boolean; sms: boolean }) =>
      resendOf(m, 'parking', { ...ticks, wa: false });

    expect(check({ email: true, sms: false })).toMatchObject({ count: 1, still: 8 });
    expect(check({ email: false, sms: true })).toMatchObject({ count: 6, still: 3 });
    expect(check({ email: true, sms: true })).toMatchObject({ count: 6, still: 3 });
  });

  it.each([
    ['added', 'joaquin'],
    ['fixed', 'tomas'],
    ['notNow', 'tomas'],
  ] as const)('keeps the email of someone %s when a phone is added after it', (state, key) => {
    const before = run(startOf(state, false), { type: 'notNowFor', key });
    const after = run(
      before,
      { type: 'fixed', key, address: '+34 612 345 678', how: 'addPhone' },
      { type: 'notNowFor', key },
    );
    const emailOnly = { email: true, sms: false, wa: false };

    const told = (m: Messages) => resendOf(m, 'parking', emailOnly);

    expect(told(before).count).toBe(2);
    expect(told(after).count).toBe(2);
    expect(told(after).names).toEqual(told(before).names);
  });

  it('counts the credits of every text, and of WhatsApp in place of a text', () => {
    const m = startOf('reasons', false);
    const sms = { email: true, sms: true, wa: false };
    const withWa = { ...sms, wa: true };

    expect(resendOf(m, 'parking', sms)).toMatchObject({ texts: 5, credits: 151 });
    expect(resendSaysOf(resendOf(m, 'parking', sms), sms, 1500).credits).toBe(
      'Texts use 151 credits. Credits after sending: 1,349.',
    );
    expect(resendOf(m, 'parking', withWa)).toMatchObject({
      texts: 4,
      whatsApps: 1,
      credits: 143,
      whatsAppCredits: 2,
    });
    expect(resendSaysOf(resendOf(m, 'parking', withWa), withWa, 1500).credits).toBe(
      'Texts and WhatsApp messages use 143 credits. Credits after sending: 1,357.',
    );
  });

  it('words the left-out lines for one guest and for more', () => {
    expect(say.leftOutInProgress(1)).toBe(
      'Leaves out one guest whose delivery is still in progress.',
    );
    expect(say.leftOutInProgress(2)).toBe(
      'Leaves out 2 guests whose delivery is still in progress.',
    );
    expect(say.leftOutHeld(1)).toBe('Leaves out one guest whose delivery is held for credits.');
    expect(say.leftOutHeld(2)).toBe('Leaves out 2 guests whose delivery is held for credits.');
  });

  it('from an invitation and from a message just sent has nobody to tell until an address is added', () => {
    expect(resendOf(startOf('resendInvited', false), 'invite')).toMatchObject({
      n: 2,
      count: 0,
      unconfirmed: 0,
    });
    expect(resendOf(startOf('resendSent', false), 'draft')).toMatchObject({
      n: 2,
      count: 0,
      names: [
        'Tomás Ferreira · Address is bouncing · No phone number',
        'Joaquín Ruiz · No email address · No phone number',
      ],
    });

    const added = run(
      startOf('invitedReached', false),
      { type: 'fixed', key: 'joaquin', address: 'joaquin.ruiz@gmail.com', how: 'addEmail' },
      { type: 'notNowFor', key: 'joaquin' },
    );
    expect(resendOf(added, 'invite')).toMatchObject({ n: 2, count: 1, still: 1 });
  });

  it('names why each one still can’t be told on the ticked channels only', () => {
    const names = (email: boolean, sms: boolean) =>
      resendOf(startOf('resendSent', false), 'draft', { email, sms, wa: false }).names;

    expect(names(true, false)).toEqual([
      'Tomás Ferreira · Address is bouncing',
      'Joaquín Ruiz · No email address',
    ]);
    expect(names(false, true)).toEqual([
      'Tomás Ferreira · No phone number',
      'Joaquín Ruiz · No phone number',
    ]);
    expect(
      resendOf(startOf('resend', false), 'parking', { email: true, sms: false, wa: false }).names,
    ).toEqual(['Joaquín Ruiz · No email address', 'Sophie Laurent · Unsubscribed']);
  });
});

describe('on an event that can’t send (?state=closedEnded)', () => {
  it('refuses Send again and Resend, and still saves an address, Not now, marks and undoes', () => {
    const ended = run(
      startOf('closedEnded', false),
      { type: 'open', open: { kind: 'reached', of: 'parking' } },
      { type: 'fixed', key: 'tomas', address: 'tomas.ferreira@gmail.com' },
    );
    expect(personOf(ended, 'tomas')).toMatchObject({ offer: true });
    expect(run(ended, { type: 'sendAgain', key: 'tomas' }).again).toEqual({});
    expect(run(ended, { type: 'resending', open: true }).resending).toBe(false);
    expect(personOf(run(ended, { type: 'notNowFor', key: 'tomas' }), 'tomas')?.offer).toBe(false);

    const marked = run(ended, ...told('yuki'));
    expect(reachViewOf(marked, 'parking').title).toBe('Reached 132 of 142');
    expect(reachViewOf(run(marked, { type: 'undoTold', key: 'yuki' }), 'parking').title).toBe(
      'Reached 131 of 142',
    );
  });
});

describe('read without sending (?state=noManage)', () => {
  it('shows every status and reason, with no fix, no mark, no Send again and no Resend', () => {
    const m = run(startOf('noManage', false), {
      type: 'open',
      open: { kind: 'reached', of: 'parking' },
    });
    const view = reachViewOf(m, 'parking');
    const people = view.groups.flatMap((group) => group.people);

    expect(view.title).toBe('Reached 131 of 142');
    expect(people.length).toBeGreaterThan(0);
    expect(people.every((person) => person.fixes.length === 0 && !person.offer)).toBe(true);
    expect(people.some((person) => person.lines.length > 0)).toBe(true);
    expect(view.resend).toBe(0);
    expect(run(m, { type: 'sendAgain', key: 'tomas' }).again).toEqual({});
  });
});

describe('texts that failed (?state=reachedSmsFailed)', () => {
  it('lists seven more in Reached, email delivered and SMS failed with its reason, the counts unchanged', () => {
    const failed = reachViewOf(startOf('reachedSmsFailed', false), 'draft');
    const sent = reachViewOf(startOf('sentReached', false), 'draft');
    const reached = failed.groups.find((group) => group.key === 'reached');

    expect(failed.title).toBe(sent.title);
    expect(failed.parts).toEqual(sent.parts);
    expect(reached?.count).toBe(38);
    expect(reached?.more).toBe('and 30 more');
    expect(
      reached?.people
        .slice(1)
        .map((person) => [
          person.name,
          ...person.lines.map((line) => [line.mark, line.word, line.reason]),
        ]),
    ).toEqual(
      [
        ['Chidi Okonkwo', 'Number not in use (30005)'],
        ['Ana Pereira', 'Number cannot receive texts (30006)'],
        ['Hana Sato', 'Phone off or out of signal (30003)'],
        ['Mateo García', 'Blocked by their network (30007)'],
        ['Léa Martin', 'No reason given (30008)'],
        ['João Santos', 'No reason given'],
        ['Ngozi Eze', 'Texts cannot be sent to this country'],
      ].map(([name, reason]) => [
        name,
        ['delivered', 'Email · Delivered', '09:41'],
        ['bounced', 'SMS · Failed', reason],
        name === 'Chidi Okonkwo'
          ? ['delivered', 'Their page', 'Seen 09:42']
          : ['none', 'Their page', 'Not seen yet'],
      ]),
    );
  });
});

describe('a message sent with no channel ticked (?state=sentPageOnly)', () => {
  const pageOnly = () => startOf('sentPageOnly', false);
  const EMAIL = { email: true, sms: false, wa: false } as const;

  it('reads Reached 0 of 96 · 96 on their page only, its group last and its filter offered', () => {
    const view = reachViewOf(pageOnly(), 'draft');

    expect([view.title, view.line]).toEqual([say.reached(0, 96), say.pageOnlyCount(96)]);
    expect(groupsOf(pageOnly())).toEqual([[W.pageOnly, 96]]);
    expect(view.options.map((option) => [option.word, option.count])).toContainEqual([
      W.pageOnly,
      96,
    ]);
    expect(view.groups[0]?.more).toBe(say.moreReached(92));
  });

  it('filters to On their page only', () => {
    const view = reachViewOf(run(pageOnly(), { type: 'filter', filter: 'pageOnly' }), 'draft');

    expect(view.head).toBe(say.section(W.pageOnly, 96));
  });

  it('gives each row one line, On their page only, Try SMS instead for a mobile, and no fix', () => {
    const rows = reachViewOf(pageOnly(), 'draft').groups.flatMap((group) => group.people);

    expect(rows.map((row) => row.lines.map((line) => line.word))).toEqual([
      [W.pageOnly],
      [W.pageOnly],
      [W.pageOnly],
      [W.pageOnly],
    ]);
    expect(rows.map((row) => [row.key, row.fixes, row.trySms])).toEqual([
      ['kwame', [W.toldInPerson], true],
      ['marta', [W.toldInPerson], false],
      ['tomas', [W.toldInPerson], false],
      ['joaquin', [W.toldInPerson], false],
    ]);
  });

  it('opens the resend on Email and tells 94, leaving the bouncing address and the guest with neither', () => {
    const m = pageOnly();
    const check = resendOf(m, 'draft');

    expect(resendTicksOf(m, 'draft')).toEqual(EMAIL);
    expect([check.n, check.count, check.still]).toEqual([96, 94, 2]);
    expect(check.names).toEqual([
      `Tomás Ferreira · ${W.addressBouncing}`,
      `Joaquín Ruiz · ${W.noEmail}`,
    ]);
    expect(resendOf(m, 'draft', { email: false, sms: true, wa: false }).count).toBe(1);
    expect(resendOf(m, 'draft', { email: true, sms: true, wa: false }).count).toBe(94);
  });

  it('names each guest it still cannot tell by the ticked channels, never On their page only', () => {
    const m = pageOnly();

    expect(resendOf(m, 'draft', { email: false, sms: true, wa: false }).names).toEqual([
      `Marta Silva · ${W.noPhone}`,
      `Tomás Ferreira · ${W.noPhone}`,
    ]);
    expect(resendOf(m, 'draft', { email: true, sms: true, wa: false }).names).toEqual([
      `Tomás Ferreira · ${W.addressBouncing} · ${W.noPhone}`,
      `Joaquín Ruiz · ${W.noEmail} · ${W.noPhone}`,
    ]);
  });

  it('says Soirely tells them by, with no again, for this message and every resend of it', () => {
    const lineOf = (m: Messages) => resendSaysOf(resendOf(m, 'draft', EMAIL), EMAIL, 1500).line;

    expect(lineOf(pageOnly())).toBe(W.alreadyOnPageFirst);
    expect(resendOf(startOf('sentPageOnlyResent', false), 'draft').firstTell).toBe(true);
    expect(resendSaysOf(resendOf(startOf('resend', false), 'parking'), EMAIL, 1500).line).toBe(
      W.alreadyOnPage,
    );
  });

  it('reads Reached 0 of 96 in its row and its receipt, and 0 so far while it sends', () => {
    const draft = pageOnly().draft;
    if (draft == null) throw new Error('no draft');

    expect(draftLine(draft)).toBe(`To Coming · ${say.reached(0, 96)}`);
    expect(resultOf(draft)).toMatchObject({ reached: 0, soFar: 0 });
    expect(draftLine({ ...draft, step: 'sending', soFar: null })).toBe(
      `To Coming · ${say.soFar(0, 96)}`,
    );
  });

  it('tells Kwame by WhatsApp alone, and by WhatsApp in place of a text with SMS too', () => {
    const m = pageOnly();
    const wa = resendOf(m, 'draft', { email: false, sms: false, wa: true });
    const both = resendOf(m, 'draft', { email: false, sms: true, wa: true });

    expect([wa.count, wa.texts, wa.whatsApps]).toEqual([1, 0, 1]);
    expect([both.count, both.texts, both.whatsApps]).toEqual([1, 0, 1]);
    expect(wa.names).toEqual([
      `Marta Silva · ${W.hasNotAgreedWhatsApp}`,
      `Tomás Ferreira · ${W.hasNotAgreedWhatsApp}`,
    ]);
  });

  it('charges a resend by SMS as Send by SMS does, and holds it with no credits', () => {
    const SMS = { email: false, sms: true, wa: false } as const;
    const resent = (balance: number) =>
      run(
        { ...pageOnly(), balance, open: { kind: 'draft' }, resending: true },
        { type: 'resent', ticks: SMS },
        { type: 'open', open: { kind: 'reached', of: 'draft' } },
      );
    const credits = resendOf(pageOnly(), 'draft', SMS).credits;

    expect(resent(1500).balance).toBe(1500 - credits);
    expect(personOf(resent(1500), 'kwame')?.lines.map((line) => line.word)).toEqual([
      say.where(CHANNEL_WORD.sms, W.sent),
    ]);
    expect(resent(0).balance).toBe(0);
    expect(groupsOf(resent(0))).toEqual([
      [W.held, 1],
      [W.pageOnly, 95],
    ]);
    expect(personOf(resent(0), 'kwame')?.lines.map((line) => line.word)).toEqual([
      say.where(CHANNEL_WORD.sms, W.held),
    ]);
  });

  it('charges a resend by WhatsApp its credits, and holds it with none', () => {
    const WA = { email: false, sms: false, wa: true } as const;
    const EMAIL_WA = { email: true, sms: false, wa: true } as const;
    const resent = (balance: number, ticks: typeof WA | typeof EMAIL_WA = WA) =>
      run(
        { ...pageOnly(), balance, open: { kind: 'draft' }, resending: true },
        { type: 'resent', ticks },
        { type: 'open', open: { kind: 'reached', of: 'draft' } },
      );
    const credits = resendOf(pageOnly(), 'draft', WA).whatsAppCredits;

    expect(credits).toBeGreaterThan(0);
    expect(resent(1500).balance).toBe(1500 - credits);
    expect(personOf(resent(1500), 'kwame')?.lines.map((line) => [line.word, line.reason])).toEqual([
      [CHANNEL_WORD.wa, W.sending],
    ]);
    expect(resent(0).balance).toBe(0);
    expect(groupsOf(resent(0))).toEqual([
      [W.held, 1],
      [W.pageOnly, 95],
    ]);
    expect(personOf(resent(0), 'kwame')?.lines.map((line) => line.word)).toEqual([
      say.where(CHANNEL_WORD.wa, W.held),
    ]);
    expect(personOf(resent(0, EMAIL_WA), 'kwame')?.lines.map((line) => line.word)).toEqual([
      CHANNEL_WORD.email,
      say.where(CHANNEL_WORD.wa, W.held),
    ]);
    expect(groupsOf(resent(0, EMAIL_WA))[0]).toEqual([W.inProgress, 94]);
  });

  it('after a resend by email, counts 94 in progress by Email · Sending… and leaves 2 on their page only', () => {
    const m = run(
      { ...pageOnly(), open: { kind: 'draft' }, resending: true },
      { type: 'resent', ticks: EMAIL },
      { type: 'open', open: { kind: 'reached', of: 'draft' } },
    );
    const view = reachViewOf(m, 'draft');

    expect(groupsOf(m)).toEqual([
      [W.inProgress, 94],
      [W.pageOnly, 2],
    ]);
    expect(view.line).toBe([say.inProgressCount(94), say.pageOnlyCount(2)].join(' · '));
    expect(personOf(m, 'kwame')?.lines.map((line) => [line.word, line.reason])).toEqual([
      [CHANNEL_WORD.email, W.sending],
    ]);
    expect(personOf(m, 'joaquin')?.lines.map((line) => line.word)).toEqual([W.pageOnly]);
    expect(groupsOf(startOf('sentPageOnlyResent', false))).toEqual(groupsOf(m));
  });

  it('moves a guest texted by Try SMS instead to In progress with the text line alone', () => {
    const m = run(
      pageOnly(),
      { type: 'trySms', key: 'kwame' },
      { type: 'sendBySms', key: 'kwame' },
    );

    expect(groupsOf(m)).toEqual([
      [W.inProgress, 1],
      [W.pageOnly, 95],
    ]);
    expect(personOf(m, 'kwame')?.lines.map((line) => line.word)).toEqual([
      say.where(CHANNEL_WORD.sms, W.sent),
    ]);
  });

  it('moves a mark to Marked as told, the mark in place of the page-only line, and back on Undo', () => {
    const marked = run(pageOnly(), ...told('marta'));

    expect(personOf(marked, 'marta')?.lines).toHaveLength(1);
    expect(groupsOf(marked)).toContainEqual([W.markedAsTold, 1]);
    expect(groupsOf(run(marked, { type: 'undoTold', key: 'marta' }))).toEqual([[W.pageOnly, 96]]);
  });

  it('counts the whole audience it went to, 142 on All guests', () => {
    const all = (m: Messages): Messages =>
      m.draft == null ? m : { ...m, draft: { ...m.draft, to: 'all' } };
    const view = reachViewOf(all(pageOnly()), 'draft');

    expect([view.title, view.line]).toEqual([say.reached(0, 142), say.pageOnlyCount(142)]);
    expect(groupsOf(all(pageOnly()))).toEqual([[W.pageOnly, 142]]);
    expect([
      resendOf(all(pageOnly()), 'draft').n,
      resendOf(all(pageOnly()), 'draft').count,
    ]).toEqual([142, 140]);

    const resent = run(
      { ...all(pageOnly()), open: { kind: 'draft' }, resending: true },
      { type: 'resent', ticks: EMAIL },
      { type: 'open', open: { kind: 'reached', of: 'draft' } },
    );
    expect(groupsOf(resent)).toEqual([
      [W.inProgress, 140],
      [W.pageOnly, 2],
    ]);
  });

  describe('the next message starts with nobody resent, texted or marked', () => {
    const sentWith = (m: Messages, channels: { email: boolean; sms: boolean; wa: boolean }) =>
      m.draft == null
        ? m
        : {
            ...m,
            draft: { ...m.draft, to: 'coming' as const, step: 'sent' as const, channels },
            open: { kind: 'reached' as const, of: 'draft' as const },
          };
    const NONE = { email: false, sms: false, wa: false };
    const before = () =>
      run(
        startOf('sentPageOnlyResent', false),
        { type: 'trySms', key: 'kwame' },
        { type: 'sendBySms', key: 'kwame' },
        ...told('tomas'),
      );

    it('after a resend, a page-only follow-up is on 96 pages only, and offers a resend to 96', () => {
      const m = sentWith(reduceReach(before(), { type: 'followUp', base: null }), NONE);
      const view = reachViewOf(m, 'draft');

      expect([view.title, view.line]).toEqual([say.reached(0, 96), say.pageOnlyCount(96)]);
      expect(groupsOf(m)).toEqual([[W.pageOnly, 96]]);
      expect(resendOf(m, 'draft').n).toBe(96);
    });

    it('so does a new page-only message', () => {
      const m = sentWith(reduceReach(before(), { type: 'newMessage' }), NONE);

      expect(groupsOf(m)).toEqual([[W.pageOnly, 96]]);
    });

    it('and a new message by Email and SMS draws each row as a message that was never resent', () => {
      const both = { email: true, sms: true, wa: false };
      const m = sentWith(reduceReach(before(), { type: 'newMessage' }), both);
      const clean = sentWith(pageOnly(), both);

      expect(reachViewOf(m, 'draft').groups).toEqual(reachViewOf(clean, 'draft').groups);
    });

    const reopened = (m: Messages, id: string) =>
      sentWith(reduceReach(m, { type: 'openThread', id }), NONE);

    it('and opening the resent message again finds its own resend, 94 in progress', () => {
      const first = startOf('sentPageOnlyResent', false);
      const id = first.thread?.id ?? '';
      const back = reopened(reduceReach(first, { type: 'newMessage' }), id);

      expect(reachViewOf(back, 'draft').line).toBe(reachViewOf(first, 'draft').line);
      expect(reachViewOf(back, 'draft').line).toContain(say.inProgressCount(94));
      expect(resendOf(back, 'draft').n).toBe(resendOf(first, 'draft').n);
    });

    it("and the first message does not take the second one's resend", () => {
      const first = startOf('sentPageOnly', false);
      const id = first.thread?.id ?? '';
      const second = sentWith(reduceReach(first, { type: 'newMessage' }), NONE);
      const resent = {
        ...second,
        resentOn: { 'draft.kwame': ['email'] as const },
        resentOut: 94,
      };
      const back = reopened(resent, id);

      expect(groupsOf(back)).toEqual([[W.pageOnly, 96]]);
      expect(resendOf(back, 'draft').n).toBe(96);
    });

    it('and says nothing was sent to Kwame on a new message or a follow-up that sent him nothing', () => {
      const next = sentWith(reduceReach(before(), { type: 'newMessage' }), NONE);
      const followUp = sentWith(reduceReach(before(), { type: 'followUp', base: null }), NONE);

      expect([reachViewOf(next, 'draft').status, reachViewOf(followUp, 'draft').status]).toEqual([
        null,
        null,
      ]);
    });

    it('and opens no Try SMS instead left open on the last message', () => {
      const open = run(startOf('sentPageOnly', false), { type: 'trySms', key: 'kwame' });
      const m = sentWith(reduceReach(open, { type: 'newMessage' }), NONE);

      expect(personOf(m, 'kwame')?.trying).toBeUndefined();
    });
  });

  describe('an address fixed on another message', () => {
    const NONE = { email: false, sms: false, wa: false };
    const pageOnlyAfter = (m: Messages): Messages => {
      const next = reduceReach(m, { type: 'newMessage' });
      if (next.draft == null) throw new Error('no draft');

      return {
        ...next,
        draft: { ...next.draft, to: 'coming', step: 'sent', channels: NONE },
        open: { kind: 'reached', of: 'draft' },
      };
    };

    it('before a page-only message reads On their page only, and the check tells them by email', () => {
      const m = pageOnlyAfter(startOf('fixed', false));
      const tomas = personOf(m, 'tomas');
      const check = resendOf(m, 'draft');

      expect(tomas?.lines.map((line) => line.word)).toEqual([W.pageOnly]);
      expect([tomas?.updated, tomas?.offer]).toEqual([undefined, false]);
      expect([check.count, check.still]).toEqual([95, 1]);
      expect(check.names).toEqual([`Joaquín Ruiz · ${W.noEmail}`]);
    });

    it('a phone added before a page-only message is texted by a resend the check counted it in', () => {
      const SMS = { email: false, sms: true, wa: false } as const;
      const added = run(startOf('fixed', false), {
        type: 'fixed',
        key: 'joaquin',
        address: '+34 612 345 678',
        how: 'addPhone',
      });
      const m = { ...pageOnlyAfter(added), balance: 1500 };
      const check = resendOf(m, 'draft', SMS);
      const resent = run(
        { ...m, open: { kind: 'draft' }, resending: true },
        { type: 'resent', ticks: SMS },
        { type: 'open', open: { kind: 'reached', of: 'draft' } },
      );
      const pageOnlyLeft = (one: Messages) =>
        reachViewOf(one, 'draft').groups.find((group) => group.word === W.pageOnly)?.count ?? 0;

      expect(check.count).toBe(pageOnlyLeft(m) - pageOnlyLeft(resent));
      expect(resent.balance).toBe(1500 - check.credits);
      expect(personOf(resent, 'joaquin')?.lines.map((line) => line.word)).toEqual([
        say.where(CHANNEL_WORD.sms, W.sent),
      ]);
    });

    it('after a page-only message reads changed since, and the check tells them by email', () => {
      const m = run(startOf('sentPageOnly', false), {
        type: 'fixed',
        key: 'tomas',
        address: 'tomas.ferreira@gmail.com',
      });
      const check = resendOf(m, 'draft');

      expect(personOf(m, 'tomas')?.updated).toBe(W.emailChangedSince);
      expect([check.count, check.still]).toEqual([95, 1]);
      expect(check.names).toEqual([`Joaquín Ruiz · ${W.noEmail}`]);
    });

    it('after a page-only message and Send again reads only the email sent, not On their page only', () => {
      const m = run(
        startOf('sentPageOnly', false),
        { type: 'fixed', key: 'tomas', address: 'tomas.ferreira@gmail.com' },
        { type: 'sendAgain', key: 'tomas' },
      );

      expect(personOf(m, 'tomas')?.lines.map((line) => line.word)).toEqual([
        [CHANNEL_WORD.email, W.sent, m.again['draft.tomas']].join(' · '),
      ]);
    });
  });

  it('gives way to Not reached once the filter is on the group and nobody is left in it', () => {
    const m = run(
      { ...startOf('sentPageOnlyResent', false), filter: 'pageOnly' },
      ...told('tomas', 'joaquin'),
    );

    expect(m.filter).toBe('notReached');
  });
});
