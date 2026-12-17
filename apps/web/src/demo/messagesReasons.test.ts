import { describe, expect, it } from 'vitest';

import {
  type Inbox,
  type Unreached,
  KIND_ORDER,
  MW,
  REASONS_UNREACHED,
  changed,
  earlierReachLine,
  emailBounced,
  filled,
  isQuiet,
  legendWord,
  many,
  outsIn,
  reachedOfThread,
  resendOf,
  resendTicksOf,
  seedOf,
  showAfter,
  showItems,
  tellHref,
  textedOf,
  textedPerson,
  trySmsOf,
  trySmsOffered,
  wentOnOf,
  whoOf,
} from './messages.ts';
import { GROUPS } from './messagesTo.ts';

const TICKS = { email: true, sms: true, whatsApp: false };

function who(inbox: Inbox) {
  return whoOf(inbox, 'reasons', 'parking', GROUPS);
}

function personIn(inbox: Inbox, id: string): Unreached | undefined {
  return who(inbox)
    .groups.flatMap((group) => group.people)
    .find((one) => one.id === id);
}

function offered(inbox: Inbox): string[] {
  return who(inbox)
    .groups.flatMap((group) => group.people)
    .filter((one) => one.fixes.includes('trySms'))
    .map((one) => one.id);
}

describe('Who it reached, every reason and Try SMS instead (sc-3966)', () => {
  const reasons = seedOf('reasons');

  it('counts Parking told by Email only: 133 of 142, Failed and Skipped as groups of their own', () => {
    const { reach, line } = who(reasons);

    expect(reach.reached).toBe(133);
    expect(line).toBe(
      'Seen by 87 on their page · 2 bounced · 2 failed · 1 opted out · 2 skipped · 2 no email or phone',
    );
  });

  it('words each reason as sc-3942 does', () => {
    const why = (id: string) => personIn(reasons, id)?.lines[0];

    expect(why('chidi')).toMatchObject({
      word: 'Email · Failed',
      why: 'We could not send this email',
    });
    expect(why('rafael')).toMatchObject({
      word: 'Email · Failed',
      why: 'Soirely cannot email this address',
    });
    expect(why('yuki')).toMatchObject({ word: 'Email · Not sent', why: 'Address is bouncing' });
    expect(why('diego')).toMatchObject({
      word: 'Email · Not sent',
      why: 'Reported an earlier email as spam',
    });
    expect(personIn(reasons, 'kemi')?.lines[0]?.word).toBe('Email · Reported as spam');
  });

  it('offers Try SMS instead by the person, whatever their email line reads', () => {
    expect(offered(reasons)).toEqual(['olumide', 'chidi', 'rafael', 'sophie', 'yuki']);
    expect(personIn(reasons, 'olumide')?.fixes).toEqual([
      'trySms',
      'fixEmail',
      'tellWhatsApp',
      'toldInPerson',
    ]);
  });

  it('offers Tell on WhatsApp beside Mark as told in person, to a mobile number that takes texts (sc-115363)', () => {
    const told = who(reasons)
      .groups.flatMap((group) => group.people)
      .filter((one) => one.fixes.includes('tellWhatsApp'))
      .map((one) => one.id);

    expect(told).toEqual(['olumide', 'chidi', 'rafael', 'sophie', 'yuki']);
    expect(personIn(reasons, 'diego')?.fixes).not.toContain('tellWhatsApp');
    expect(
      personIn(changed(reasons, { kind: 'textSms', id: 'olumide' }), 'olumide')?.fixes,
    ).toEqual(['tellWhatsApp', 'toldInPerson']);
    expect(personIn(reasons, 'joaquin')?.fixes).not.toContain('tellWhatsApp');

    const olumide = personIn(reasons, 'olumide');
    const href = olumide == null ? '' : tellHref(olumide);

    expect(href.startsWith('whatsapp://send?phone=2348035550142&text=')).toBe(true);
    expect(href).not.toMatch(/wa\.me|whatsapp\.com/u);
    expect(decodeURIComponent(href)).toContain('a new message about');
  });

  it('writes the notice in the language sc-3790 picks for each guest', () => {
    const notice = (id: string) => {
      const one = REASONS_UNREACHED.find((guest) => guest.id === id);

      return one == null ? '' : decodeURIComponent(tellHref(one));
    };

    expect(notice('rafael')).toContain('uma nova mensagem sobre');
    expect(notice('sophie')).toContain('un nouveau message à propos de');
    expect(notice('chidi')).toContain('a new message about');
  });

  it('never offers it without a mobile, to one who stopped texts, or once a text went', () => {
    const [tomas, olumide] = REASONS_UNREACHED;
    const diego = REASONS_UNREACHED.find((one) => one.id === 'diego');

    expect(tomas && trySmsOffered(tomas)).toBe(false);
    expect(diego && trySmsOffered(diego)).toBe(false);
    expect(olumide && trySmsOffered(textedPerson(olumide, 'sent'))).toBe(false);
    expect(olumide && trySmsOffered({ ...olumide, kind: 'inProgress' })).toBe(false);
    expect(olumide && trySmsOffered({ ...olumide, kind: 'held' })).toBe(false);
  });

  it('never offers it once a channel was too late to send', () => {
    const chidi = REASONS_UNREACHED.find((one) => one.id === 'chidi');
    const late = chidi && {
      ...chidi,
      lines: [...chidi.lines, { mark: 'notsent' as const, word: 'WhatsApp · Not sent: too late' }],
    };

    expect(chidi && trySmsOffered(chidi)).toBe(true);
    expect(late && trySmsOffered(late)).toBe(false);
  });

  it('leaves only Mark as told in person once a text went, and keeps the bounce by the line', () => {
    const olumide = REASONS_UNREACHED.find((one) => one.id === 'olumide');
    const texted = olumide && textedPerson(olumide, 'sent');

    expect(texted?.fixes).toEqual(['toldInPerson']);
    expect(texted?.kind).toBe('inProgress');
    expect(texted && emailBounced(texted)).toBe(true);
  });

  it('never offers it to someone marked as told', () => {
    const told = changed(reasons, { kind: 'toldInPerson', id: 'sophie', thread: 'parking' });
    const marked = who(told).groups.find((group) => group.key === 'told');

    expect(marked?.people.map((one) => one.id)).toEqual(['sophie']);
    expect(marked?.people[0]?.fixes).toEqual([]);
    expect(offered(told)).not.toContain('sophie');
  });

  it('shows the text’s count and credits before anything goes', () => {
    expect(trySmsOf({ perPart: 62, theirTime: '10:41' }, 1500)).toEqual({
      credits: 62,
      count: 'SMS · 1 part · GSM-7 · 154 characters',
      uses: 'This text uses 62 credits.',
      after: 'Credits after sending: 1,438.',
      waits: null,
      quiet: null,
    });
  });

  it('adds the quiet-hours line outside 09:00 to 20:00 their time', () => {
    expect(isQuiet('06:41')).toBe(true);
    expect(isQuiet('09:00')).toBe(false);
    expect(isQuiet('19:59')).toBe(false);
    expect(isQuiet('20:00')).toBe(true);
    expect(trySmsOf({ perPart: 10, theirTime: '06:41' }, 1500)).toMatchObject({
      after: 'Credits after sending: 1,490.',
      quiet: 'This text waits until 09:00, their time.',
    });
  });

  it('waits for credits in place of Credits after sending when they fall short', () => {
    expect(trySmsOf({ perPart: 9, theirTime: '09:41' }, 0)).toMatchObject({
      uses: 'This text uses 9 credits.',
      after: null,
      waits: '1 SMS message will wait for credits.',
    });
  });

  it('after Send by SMS counts them In progress, or Held when credits fall short, out of the resend', () => {
    const sent = changed(reasons, { kind: 'textSms', id: 'olumide' });

    expect(personIn(sent, 'olumide')).toMatchObject({ kind: 'inProgress' });
    expect(personIn(sent, 'olumide')?.lines.map((line) => line.word)).toEqual([
      'Email · Bounced',
      'SMS · Sent',
      'Their page',
    ]);
    expect(sent.balance).toBe(1438);
    expect(who(sent).line).toBe(
      'Seen by 87 on their page · 1 in progress · 1 bounced · 2 failed · 1 opted out · 2 skipped · 2 no email or phone',
    );
    expect(who(sent).waiting).toHaveLength(8);
    expect(resendOf(sent, 'parking', TICKS, GROUPS).waiting).toBe(8);

    const quiet = changed(reasons, { kind: 'textSms', id: 'rafael' });

    expect(personIn(quiet, 'rafael')?.lines[1]).toEqual({
      mark: 'held',
      word: 'SMS',
      why: 'Waiting until 09:00, their time',
    });

    const held = changed({ ...reasons, balance: 0 }, { kind: 'textSms', id: 'yuki' });

    expect(personIn(held, 'yuki')).toMatchObject({ kind: 'held' });
    expect(personIn(held, 'yuki')?.lines[1]?.word).toBe('SMS · Held');
    expect(held.balance).toBe(0);
    expect(who(held).line).toContain('1 held');
  });

  it('opens the resend check on the channels the message went on, or Email on none', () => {
    const emailOnly = { email: true, sms: false, whatsApp: false };
    const reasons = seedOf('reasons');

    expect(resendTicksOf(reasons, 'parking')).toEqual(emailOnly);
    expect(resendOf(reasons, 'parking', emailOnly, GROUPS)).toMatchObject({ count: 0 });
    expect(resendOf(reasons, 'parking', { ...emailOnly, sms: true }, GROUPS)).toMatchObject({
      count: 5,
    });
    expect(resendTicksOf(seedOf('resend'), 'parking')).toEqual(TICKS);
    const sent = seedOf('resendSent');
    const none = { email: false, sms: false, whatsApp: false };
    expect(
      resendTicksOf({ ...sent, outs: sent.outs.map((out) => ({ ...out, ticks: none })) }, 'new'),
    ).toEqual(emailOnly);
  });

  it('keeps a sample’s own channels after a follow-up on other channels', () => {
    const emailOnly = { email: true, sms: false, whatsApp: false };
    const follow = seedOf('followUp').outs[1];
    if (follow == null) throw new Error('followUp has no follow-up');
    const after = (inbox: Inbox, ticks: typeof TICKS): Inbox => ({
      ...inbox,
      outs: [{ ...follow, thread: 'parking', ticks }],
    });

    expect(wentOnOf(after(seedOf('reasons'), TICKS), 'parking')).toEqual(emailOnly);
    expect(resendTicksOf(after(seedOf('reasons'), TICKS), 'parking')).toEqual(emailOnly);
    expect(wentOnOf(after(seedOf('reached'), emailOnly), 'parking')).toEqual(TICKS);
    expect(resendTicksOf(after(seedOf('reached'), emailOnly), 'parking')).toEqual(TICKS);
  });

  it('sends Parking by WhatsApp too where the stop caught a WhatsApp message of it (sc-156159)', () => {
    expect(wentOnOf(seedOf('stoppedCaught'), 'parking')).toEqual({
      email: true,
      sms: true,
      whatsApp: true,
    });
  });

  it('opens a sent scheduled message’s resend on the channels it was scheduled with', () => {
    const emailOnly = { email: true, sms: false, whatsApp: false };
    const base = seedOf('editSent');
    const sent: Inbox = {
      ...base,
      scheds: base.scheds.map((one) => ({ ...one, ticks: emailOnly, outcome: 'sent' as const })),
    };

    expect(wentOnOf(sent, 'sched')).toEqual(emailOnly);
    expect(resendTicksOf(sent, 'sched')).toEqual(emailOnly);
  });

  it('words the Not confirmed line for one guest as the AC does', () => {
    expect(many('notConfirmedIncluded', 1)).toBe(
      'Includes one guest whose delivery was not confirmed. They may already have this message.',
    );
    expect(many('notConfirmedIncluded', 2)).toBe(
      'Includes 2 guests whose delivery was not confirmed. They may already have this message.',
    );
  });

  it('says in the resend check how many in progress and held it left out', () => {
    const leftOut = seedOf('resendLeftOut');

    expect(personIn(leftOut, 'chidi')?.kind).toBe('inProgress');
    expect(personIn(leftOut, 'olumide')?.kind).toBe('held');
    expect(leftOut.resend).toEqual({ thread: 'parking', ticks: TICKS });
    expect(leftOut.balance).toBe(0);
    expect(resendOf(leftOut, 'parking', TICKS, GROUPS)).toMatchObject({
      waiting: 7,
      count: 3,
      still: 4,
      inProgress: 1,
      held: 1,
      texts: 3,
    });
    expect(resendOf(seedOf('reasons'), 'parking', TICKS, GROUPS)).toMatchObject({
      inProgress: 0,
      held: 0,
    });
  });

  it('counts who the resend can tell by the ticks, and says WhatsApp messages wait for credits', () => {
    const leftOut = seedOf('resendLeftOut');
    const check = (ticks: Partial<typeof TICKS>) =>
      resendOf(leftOut, 'parking', { ...TICKS, ...ticks }, GROUPS);

    expect(check({ sms: false })).toMatchObject({
      waiting: 7,
      count: 0,
      still: 7,
      inProgress: 1,
      held: 1,
      texts: 0,
      whatsApps: 0,
    });
    expect(check({ email: false })).toMatchObject({ count: 3, still: 4, texts: 3 });
    expect(check({ whatsApp: true })).toMatchObject({ count: 3, texts: 2, whatsApps: 1 });
    expect(check({ sms: false, whatsApp: true })).toMatchObject({
      count: 1,
      still: 6,
      texts: 0,
      whatsApps: 1,
    });
    expect(check({ email: false, sms: false, whatsApp: true })).toMatchObject({
      count: 1,
      still: 6,
      texts: 0,
      whatsApps: 1,
    });
  });

  it('tells someone given both an email address and a phone number on each, by the ticks', () => {
    const both = [
      { fix: 'addEmail', address: 'joaquin.ruiz@gmail.com' },
      { fix: 'addPhone', address: '+34 612 345 678' },
    ] as const;
    const added = both.reduce(
      (inbox: Inbox, add) =>
        changed(changed(inbox, { kind: 'fixed', id: 'joaquin', thread: 'parking', ...add }), {
          kind: 'notNow',
          id: 'joaquin',
          thread: 'parking',
        }),
      seedOf('reasons'),
    );
    const check = (ticks: Partial<typeof TICKS>) =>
      resendOf(added, 'parking', { ...TICKS, ...ticks }, GROUPS);

    expect(check({ sms: false })).toMatchObject({ count: 1, still: 8 });
    expect(check({ email: false })).toMatchObject({ count: 6, still: 3 });
    expect(check({})).toMatchObject({ count: 6, still: 3 });
  });

  it('counts the credits of every text and WhatsApp message the resend sends', () => {
    const reasons = seedOf('reasons');
    const check = (ticks: Partial<typeof TICKS>) =>
      resendOf(reasons, 'parking', { ...TICKS, ...ticks }, GROUPS);

    expect(check({})).toMatchObject({ texts: 5, credits: 151, whatsAppCredits: 0 });
    expect(check({ whatsApp: true })).toMatchObject({
      texts: 4,
      whatsApps: 1,
      credits: 143,
      whatsAppCredits: 2,
    });
  });

  it('decides what Send by SMS does from the credits and their time', () => {
    expect(textedOf({ perPart: 62, theirTime: '10:41' }, 1500)).toBe('sent');
    expect(textedOf({ perPart: 10, theirTime: '06:41' }, 1500)).toBe('waiting');
    expect(textedOf({ perPart: 9, theirTime: '06:41' }, 0)).toBe('held');
  });

  it('opens each state as its board draws it', () => {
    expect(seedOf('trySmsShort').balance).toBe(0);
    expect(personIn(seedOf('trySmsSent'), 'olumide')?.kind).toBe('inProgress');
    expect(personIn(seedOf('closedReached'), 'tomas')).toMatchObject({ offer: true });
  });

  it('draws a text the guest’s night holds first in In progress, counted in the 56', () => {
    const progress = whoOf(seedOf('reachedQuiet'), 'new', 'new', GROUPS).groups.find(
      (group) => group.key === 'inProgress',
    );

    expect(progress?.people[0]).toMatchObject({ id: 'valentina', kind: 'inProgress' });
    expect(progress?.people[0]?.lines[0]?.why).toBe('Waiting until 09:00, their time');
    expect(progress).toMatchObject({ count: 56, more: 53 });
  });
});

describe('Who it reached, a message sent on their page only (sc-3966, pm 14 Dec)', () => {
  const EMAIL = { email: true, sms: false, whatsApp: false };
  const pageOnly = seedOf('sentPageOnly');
  const whoIn = (inbox: Inbox) => whoOf(inbox, 'pageOnly', 'new', GROUPS);
  const group = (inbox: Inbox, key: string) => whoIn(inbox).groups.find((one) => one.key === key);
  const rowOf = (inbox: Inbox, id: string) =>
    whoIn(inbox)
      .groups.flatMap((one) => one.people)
      .find((one) => one.id === id);
  const lines = (inbox: Inbox, id: string) =>
    rowOf(inbox, id)?.lines.map((line) => [line.word, line.why].filter(Boolean).join(' · '));

  it('opens on the reach of a message sent with no channel ticked', () => {
    expect(reachedOfThread('new', pageOnly)).toBe('pageOnly');
    expect(reachedOfThread('new', seedOf('sentReached'))).toBe('new');
    expect(pageOnly.pane).toEqual({ kind: 'reached', of: 'pageOnly', thread: 'new' });
  });

  it('counts nobody reached, all 96 on their page only, and nobody seen', () => {
    const { reach, line } = whoIn(pageOnly);

    expect(reach).toMatchObject({ reached: 0, of: 96, seen: 0 });
    expect(`${filled(MW.reached, { count: reach.reached, total: reach.of })} · ${line}`).toBe(
      'Reached 0 of 96 · 96 on their page only',
    );
    expect(legendWord('pageOnly')).toBe('On their page only');
    expect([many('pageOnlyCount', 1), many('pageOnlyCount', 2)]).toEqual([
      '1 on their page only',
      '2 on their page only',
    ]);
  });

  it('puts On their page only last among the not-reached groups, after No email or phone', () => {
    expect(KIND_ORDER.at(-1)).toBe('pageOnly');
    expect(KIND_ORDER.indexOf('pageOnly')).toBeGreaterThan(KIND_ORDER.indexOf('none'));
    expect(group(pageOnly, 'pageOnly')).toMatchObject({ name: 'On their page only', count: 96 });
    expect(group(pageOnly, 'pageOnly')?.people.map((one) => one.name)).toEqual([
      'Kwame Mensah',
      'Marta Silva',
      'Tomás Ferreira',
      'Joaquín Ruiz',
    ]);
    expect(group(pageOnly, 'pageOnly')?.more).toBe(92);
  });

  it('offers On their page only in the Filter while it has someone', () => {
    const items = showItems(whoIn(pageOnly));

    expect(items.map((item) => [item.word, item.count])).toEqual([
      ['Everyone', 96],
      ['Not reached', 96],
      ['On their page only', 96],
      ['Reached', 0],
      ['Marked as told', 0],
    ]);
  });

  it('draws one line in place of the channels and the page, and no fix', () => {
    for (const id of ['kwame', 'marta', 'tomas', 'joaquin']) {
      expect(lines(pageOnly, id)).toEqual(['On their page only']);
      expect(rowOf(pageOnly, id)?.lines[0]?.mark).toBe('none');
    }
    expect(rowOf(pageOnly, 'kwame')?.fixes).toEqual(['trySms', 'toldInPerson']);
    for (const id of ['marta', 'tomas', 'joaquin'])
      expect(rowOf(pageOnly, id)?.fixes).toEqual(['toldInPerson']);
  });

  it('opens the resend on Email and counts 94 told, the 2 left as the check lists them', () => {
    expect(resendTicksOf(pageOnly, 'new')).toEqual(EMAIL);
    expect(resendOf(pageOnly, 'new', EMAIL, GROUPS)).toMatchObject({
      waiting: 96,
      count: 94,
      still: 2,
      cant: ['Tomás Ferreira · Address is bouncing', 'Joaquín Ruiz · No email address'],
      credits: 0,
      inProgress: 0,
    });
  });

  it('names each one it still cannot tell by the ticked channels, never On their page only', () => {
    expect(
      resendOf(pageOnly, 'new', { email: false, sms: true, whatsApp: false }, GROUPS).cant.slice(
        0,
        2,
      ),
    ).toEqual(['Marta Silva · No phone number', 'Tomás Ferreira · No phone number']);
    expect(resendOf(pageOnly, 'new', TICKS, GROUPS).cant).toEqual([
      'Tomás Ferreira · Address is bouncing · No phone number',
      'Joaquín Ruiz · No email address · No phone number',
    ]);
  });

  it('tells only Kwame by SMS alone, and Kwame by SMS too with Email', () => {
    expect(
      resendOf(pageOnly, 'new', { email: false, sms: true, whatsApp: false }, GROUPS),
    ).toMatchObject({ count: 1, still: 95, texts: 1, credits: 9 });
    expect(resendOf(pageOnly, 'new', TICKS, GROUPS)).toMatchObject({
      count: 94,
      still: 2,
      texts: 1,
    });
  });

  it('tells by an address fixed or a phone added on another message, and sends what it counted', () => {
    const SMS = { email: false, sms: true, whatsApp: false };
    const fixed = changed(
      changed(pageOnly, {
        kind: 'fixed',
        id: 'tomas',
        thread: 'parking',
        fix: 'fixEmail',
        address: 'tomas.ferreira@gmail.com',
      }),
      {
        kind: 'fixed',
        id: 'joaquin',
        thread: 'parking',
        fix: 'addPhone',
        address: '+34 612 345 678',
      },
    );
    const byEmail = resendOf(fixed, 'new', EMAIL, GROUPS);
    const bySms = resendOf(fixed, 'new', SMS, GROUPS);
    const resent = changed(fixed, { kind: 'resent', thread: 'new', ticks: SMS });

    expect(byEmail).toMatchObject({
      count: 95,
      still: 1,
      cant: ['Joaquín Ruiz · No email address'],
    });
    expect(bySms).toMatchObject({ count: 2, texts: 2, credits: 10 });
    expect(group(fixed, 'pageOnly')?.count).toBe(96);
    expect(group(resent, 'pageOnly')?.count).toBe(96 - bySms.count);
    expect(resent.balance).toBe(fixed.balance - bySms.credits);
  });

  it('tells Kwame by WhatsApp alone, and by WhatsApp in place of a text with SMS too', () => {
    expect(
      resendOf(pageOnly, 'new', { email: false, sms: false, whatsApp: true }, GROUPS),
    ).toMatchObject({ count: 1, texts: 0, whatsApps: 1 });
    expect(
      resendOf(pageOnly, 'new', { email: false, sms: true, whatsApp: true }, GROUPS),
    ).toMatchObject({ count: 1, texts: 0, whatsApps: 1 });
  });

  it('after the resend by email: 94 in progress, 2 still on their page only', () => {
    const resent = changed(pageOnly, { kind: 'resent', thread: 'new', ticks: EMAIL });
    const { reach, line } = whoIn(resent);

    expect(reach.reached).toBe(0);
    expect(line).toBe('94 in progress · 2 on their page only');
    expect(group(resent, 'inProgress')).toMatchObject({ count: 94, more: 92 });
    expect(group(resent, 'inProgress')?.people.map((one) => one.id)).toEqual(['kwame', 'marta']);
    expect(lines(resent, 'kwame')).toEqual(['Email · Sending…']);
    expect(lines(resent, 'marta')).toEqual(['Email · Sending…']);
    expect(group(resent, 'pageOnly')?.people.map((one) => one.id)).toEqual(['tomas', 'joaquin']);
    expect(group(resent, 'pageOnly')).toMatchObject({ count: 2, more: 0 });
    expect(lines(resent, 'tomas')).toEqual(['On their page only']);
    expect(resent.balance).toBe(pageOnly.balance);
    expect(whoIn(seedOf('sentPageOnlyResent'))).toEqual(whoIn(resent));
  });

  it('keeps Reached 0 of 96 in its line once another message follows it, and no seen by', () => {
    const [out] = outsIn(pageOnly, 'new');
    const [reached] = outsIn(seedOf('sentReached'), 'new');
    if (out == null || reached == null) throw new Error('no message');

    expect(earlierReachLine(out, GROUPS)).toBe('Reached 0 of 96');
    expect(earlierReachLine(reached, GROUPS)).toBe('Reached 94 of 96 · seen by 3 on their page');
  });

  it('charges a resend by WhatsApp its credits, and holds it with none', () => {
    const WA = { email: false, sms: false, whatsApp: true };
    const credits = resendOf(pageOnly, 'new', WA, GROUPS).credits;
    const resent = changed(pageOnly, { kind: 'resent', thread: 'new', ticks: WA });

    expect(credits).toBeGreaterThan(0);
    expect(resent.balance).toBe(pageOnly.balance - credits);
    expect(rowOf(resent, 'kwame')?.kind).toBe('inProgress');
    expect(lines(resent, 'kwame')).toEqual(['WhatsApp · Sending…']);

    const held = changed({ ...pageOnly, balance: 0 }, { kind: 'resent', thread: 'new', ticks: WA });

    expect(held.balance).toBe(0);
    expect(rowOf(held, 'kwame')?.kind).toBe('held');
    expect(lines(held, 'kwame')).toEqual(['WhatsApp · Held']);
    expect(whoIn(held).line).toBe('1 held · 95 on their page only');

    const both = changed(
      { ...pageOnly, balance: 0 },
      { kind: 'resent', thread: 'new', ticks: { ...WA, email: true } },
    );

    expect(rowOf(both, 'kwame')?.kind).toBe('inProgress');
    expect(lines(both, 'kwame')).toEqual(['Email · Sending…', 'WhatsApp · Held']);
  });

  it('gives Kwame the SMS line after Send by SMS, or Held at no credits', () => {
    const texted = changed(pageOnly, { kind: 'textSms', id: 'kwame' });

    expect(rowOf(texted, 'kwame')?.kind).toBe('inProgress');
    expect(lines(texted, 'kwame')).toEqual(['SMS · Sent · 09:41']);
    expect(rowOf(texted, 'kwame')?.fixes).toEqual(['toldInPerson']);
    expect(whoIn(texted).line).toBe('1 in progress · 95 on their page only');

    const held = changed({ ...pageOnly, balance: 0 }, { kind: 'textSms', id: 'kwame' });

    expect(rowOf(held, 'kwame')?.kind).toBe('held');
    expect(lines(held, 'kwame')).toEqual(['SMS · Held']);
  });

  it('marks as told in place of the page-only line, and Undo puts the row back', () => {
    const marked = changed(pageOnly, { kind: 'toldInPerson', id: 'marta', thread: 'new' });

    expect(group(marked, 'told')?.people[0]?.lines).toHaveLength(1);
    expect(group(marked, 'told')?.people[0]?.lines[0]?.word).toMatch(/^Marked as told/u);
    expect(group(marked, 'pageOnly')?.count).toBe(95);

    const undone = changed(marked, { kind: 'undoTold', id: 'marta', thread: 'new' });

    expect(whoIn(undone)).toEqual(whoIn(pageOnly));
  });

  describe('a follow-up decides its reach from its own ticks', () => {
    const NONE = { email: false, sms: false, whatsApp: false };
    const followUp = (inbox: Inbox, ticks: typeof NONE): Inbox => {
      const draft = seedOf('channelsNone').draft;
      if (draft == null) throw new Error('no draft');
      const went = changed({ ...inbox, draft: { ...draft, thread: 'new', ticks } }, { kind: 'go' });

      return { ...went, outs: went.outs.map((out) => ({ ...out, stage: 'sent' as const })) };
    };
    const busy = () =>
      changed(
        changed(seedOf('sentPageOnlyResent'), { kind: 'textSms', id: 'kwame', thread: 'new' }),
        { kind: 'toldInPerson', id: 'tomas', thread: 'new' },
      );

    it('after a resend, a text and a mark, a page-only follow-up is on 96 pages only', () => {
      const next = followUp(busy(), NONE);

      expect(reachedOfThread('new', next)).toBe('pageOnly');
      expect(whoIn(next).line).toBe('96 on their page only');
      expect(whoIn(next).reach.reached).toBe(0);
      expect(whoIn(next).waitingCount).toBe(96);
      expect(whoIn(next)).toEqual(whoIn(pageOnly));
    });

    it('under a message that went by email, a page-only follow-up is its own, and resends by Email', () => {
      const next = followUp(seedOf('sentReached'), NONE);

      expect(reachedOfThread('new', next)).toBe('pageOnly');
      expect(whoIn(next).line).toBe('96 on their page only');
      expect(resendTicksOf(next, 'new')).toEqual(EMAIL);
    });

    it('a follow-up by email under a page-only message opens the ordinary reach', () => {
      expect(reachedOfThread('new', followUp(pageOnly, TICKS))).toBe('new');
    });

    it('a follow-up by Email and SMS under a page-only message resends on Email and SMS', () => {
      expect(resendTicksOf(followUp(pageOnly, TICKS), 'new')).toEqual(TICKS);
    });

    it('a follow-up by SMS under a message by Email and SMS resends on SMS only', () => {
      const SMS = { email: false, sms: true, whatsApp: false };

      expect(outsIn(seedOf('sentReached'), 'new')[0]?.ticks).toEqual(TICKS);
      expect(resendTicksOf(followUp(seedOf('sentReached'), SMS), 'new')).toEqual(SMS);
    });

    it('cancelling a follow-up puts back the last message’s resend, text and mark', () => {
      const draft = seedOf('channelsNone').draft;
      if (draft == null) throw new Error('no draft');
      const going = changed(
        { ...busy(), draft: { ...draft, thread: 'new', ticks: NONE } },
        { kind: 'go' },
      );
      const cancelled = changed(going, { kind: 'cancel' });

      expect(outsIn(cancelled, 'new')).toHaveLength(1);
      expect(whoIn(cancelled)).toEqual(whoIn(busy()));
      expect(whoIn(cancelled).line).toMatch(/^94 in progress · /u);
      expect(resendOf(cancelled, 'new', EMAIL, GROUPS)).toEqual(
        resendOf(busy(), 'new', EMAIL, GROUPS),
      );
    });

    describe('under Parking, a page-only follow-up is its own message', () => {
      const parkingDraft = () => {
        const draft = seedOf('channelsNone').draft;
        if (draft == null) throw new Error('no draft');

        return { ...draft, thread: 'parking' as const, to: { kind: 'all' as const }, ticks: NONE };
      };
      const sentUnderParking = (inbox: Inbox): Inbox => {
        const went = changed({ ...inbox, draft: parkingDraft() }, { kind: 'go' });

        return { ...went, outs: went.outs.map((out) => ({ ...out, stage: 'sent' as const })) };
      };
      const parking = seedOf('channelsNone');
      const toldOnParking = changed(parking, {
        kind: 'toldInPerson',
        id: 'tomas',
        thread: 'parking',
      });
      const next = sentUnderParking(toldOnParking);
      const own = (inbox: Inbox) => whoOf(inbox, 'parking', 'parking', GROUPS);
      const followUpOf = (inbox: Inbox) => whoOf(inbox, 'pageOnly', 'parking', GROUPS);

      it('reads Reached 0 of 142, all on their page only, with no seen by', () => {
        expect(reachedOfThread('parking', next)).toBe('pageOnly');
        expect(followUpOf(next).reach.reached).toBe(0);
        expect(followUpOf(next).reach.of).toBe(142);
        expect(followUpOf(next).line).toBe('142 on their page only');
        expect(followUpOf(next).reach.seen).toBe(0);
      });

      it('keeps Parking’s own mark off the follow-up, and the follow-up’s off Parking', () => {
        expect(followUpOf(next).groups.find((one) => one.key === 'told')?.count ?? 0).toBe(0);
        expect(own(next)).toEqual(own(toldOnParking));

        const marked = changed(
          { ...next, pane: { kind: 'reached', of: 'pageOnly', thread: 'parking' } },
          { kind: 'toldInPerson', id: 'marta', thread: 'parking' },
        );

        expect(followUpOf(marked).groups.find((one) => one.key === 'told')?.count).toBe(1);
        expect(own(marked)).toEqual(own(toldOnParking));
        expect(marked.unreached).toEqual(next.unreached);
      });

      it('leaves Parking’s own resend as it was', () => {
        expect(resendTicksOf(next, 'parking', 'parking')).toEqual(
          resendTicksOf(parking, 'parking'),
        );
        expect(resendOf(next, 'parking', TICKS, GROUPS, 'parking')).toEqual(
          resendOf(toldOnParking, 'parking', TICKS, GROUPS),
        );
        expect(resendTicksOf(next, 'parking')).toEqual(EMAIL);
      });
    });
  });

  it('keeps a text with the conversation it was sent from', () => {
    const texted = changed(pageOnly, { kind: 'textSms', id: 'kwame', thread: 'new' });
    const another = whoOf(texted, 'pageOnly', 'new2', GROUPS);

    expect(another.line).toBe('96 on their page only');
    expect(
      another.groups.flatMap((one) => one.people).find((one) => one.id === 'kwame')?.lines,
    ).toEqual(rowOf(pageOnly, 'kwame')?.lines);
  });

  it('gives way to Not reached once nobody is left on their page only', () => {
    const resent = changed(pageOnly, { kind: 'resent', thread: 'new', ticks: EMAIL });
    const told = ['tomas', 'joaquin'].reduce(
      (inbox, id) => changed(inbox, { kind: 'toldInPerson', id, thread: 'new' }),
      resent,
    );

    expect(showAfter(whoIn(resent), 'pageOnly')).toBe('pageOnly');
    expect(showAfter(whoIn(told), 'pageOnly')).toBe('notReached');
  });
});
