import { describe, expect, it } from 'vitest';

import {
  type CannotTextState,
  ALL_CLOSED,
  CANNOT_TEXT_STATES,
  countryWords,
  namedOf,
  reachOfMobiles,
  routesOfMobiles,
  shutsNote,
  smsWhyWords,
} from './cannotText.ts';
import {
  type Inbox,
  MESSAGES_AT,
  MESSAGES_PAGES,
  changed,
  checkOf,
  followCheckOf,
  inviteCheck,
  resendOf,
  routesAfter,
  rowOf,
  seedOf,
  whoOf,
} from './messages.ts';
import { sampleEvent } from './events.ts';
import { type MakeLiveState, closedOfferOf, costOf, offerOf } from './makeLive.ts';
import { smsReachLine } from './messagesSms.ts';
import { GROUPS } from './messagesTo.ts';

const mobile = (name: string, country: string | undefined, stoppedTexts = false) => ({
  name,
  mobile: country != null,
  country,
  stoppedTexts,
});
const RYAN = mobile('Ryan Cole', 'US');
const TOLA = mobile('Tola Bakare', 'NG');
const GRACE = mobile('Grace Mensah', 'GB');
const NOBODY = mobile('Joaquín Ruiz', undefined);
const CLOSED = ['US', 'NG'];

function draftIn(state: CannotTextState) {
  const { draft } = seedOf(state);

  if (draft == null) throw new Error(`${state} opens no draft`);

  return draft;
}

const inviteIn = (state: CannotTextState) => inviteCheck(draftIn(state), 1500, GROUPS);
const checkIn = (state: CannotTextState) => followCheckOf(draftIn(state), GROUPS);
const lines = (named: readonly { name: string; why: readonly string[] }[] | undefined) =>
  named?.map((one) => [one.name, ...one.why].join(' · '));

function peopleIn(inbox: Inbox) {
  return Object.fromEntries(
    whoOf(inbox, 'cannotText', 'new', GROUPS)
      .groups.filter((group) => group.count > 0)
      .map((group) => [
        group.name,
        group.people.map((one) =>
          [one.name, ...one.lines.slice(0, -1).flatMap((line) => [line.word, line.why])].join(
            ' · ',
          ),
        ),
      ]),
  );
}

describe('Guests we can’t text, the rules (sc-201616)', () => {
  it('counts each guest under one reason in the reach line, singular for one', () => {
    const line = (...people: (typeof RYAN)[]) => smsReachLine(reachOfMobiles(people, CLOSED));

    expect(line(RYAN, TOLA, GRACE)).toBe('SMS reaches 1 of 3 · 2 in countries we can’t text');
    expect(line(TOLA)).toBe('SMS reaches 0 of 1 · 1 in a country we can’t text');
    expect(line(NOBODY, mobile('Grace Mensah', 'US', true), RYAN, TOLA)).toBe(
      'SMS reaches 0 of 4 · 1 has no mobile number, 1 stopped texts and 2 in countries we can’t text',
    );
  });

  it('names the country with its article', () => {
    expect(['US', 'GB', 'NG'].map(countryWords)).toEqual([
      'the United States',
      'the United Kingdom',
      'Nigeria',
    ]);
  });

  it('keeps Stopped texts as the only reason, closed country or open', () => {
    const stopped = mobile('Grace Mensah', 'GB', true);

    expect(smsWhyWords(stopped, ALL_CLOSED)).toBe('Stopped texts');
    expect(smsWhyWords(stopped, [])).toBe('Stopped texts');
    expect(smsWhyWords(GRACE, [])).toBeNull();
  });

  it('names nobody until a country is one of the reasons', () => {
    expect(namedOf([mobile('Grace Mensah', 'GB', true), RYAN], [])).toEqual([]);
    expect(lines(namedOf([mobile('Grace Mensah', 'GB', true), RYAN, NOBODY], CLOSED))).toEqual([
      'Grace Mensah · Stopped texts',
      'Ryan Cole · Texts to the United States are unavailable',
    ]);
  });

  it('asks for an email address alone only when every guest has a mobile in a closed country', () => {
    expect(routesOfMobiles([RYAN, TOLA], CLOSED).onlyEmailHelps).toBe(true);
    expect(routesOfMobiles([RYAN, NOBODY], CLOSED).onlyEmailHelps).toBe(false);
    expect(routesOfMobiles([RYAN, mobile('Tola', 'NG', true)], CLOSED).onlyEmailHelps).toBe(false);
  });
});

describe('Guests we can’t text, the check (sc-201616)', () => {
  it('counts, charges and waits for the one text that can go', () => {
    const check = checkIn('cannotTextCheck');

    expect(check.pills).toEqual([
      { channel: 'email', count: 3 },
      { channel: 'sms', count: 1 },
    ]);
    expect(check.sms).toBe('SMS reaches 1 of 3 · 2 in countries we can’t text');
    expect(lines(check.smsNames)).toEqual([
      'Ryan Cole · Texts to the United States are unavailable',
      'Tola Bakare · Texts to Nigeria are unavailable',
    ]);
    expect(check.credits).toBe('Texts use 9 credits. Credits after sending: 1,491.');
    expect(check.wait).toBe('The text to 1 person waits until 09:00, their time.');
    expect(check.cantTell).toBe(0);
  });

  it('says nobody is told, charges nothing and names each guest once with SMS alone', () => {
    const check = checkIn('cannotTextNobody');

    expect(check.told).toMatch(/^Soirely tells nobody it is there\./u);
    expect(check.credits).toBeNull();
    expect(check.wait).toBeNull();
    expect(check.cantTell).toBe(3);
    expect(check.smsNames).toEqual([]);
    expect(lines(check.untold)).toContain(
      'Grace Mensah · Texts to the United Kingdom are unavailable',
    );
  });

  it('keeps a stopped guest out of the countries’ count, and stopped once they reopen', () => {
    expect(checkIn('cannotTextStopped').sms).toBe(
      'SMS reaches 0 of 3 · 1 stopped texts and 2 in countries we can’t text',
    );
    expect(checkIn('cannotTextReopened').sms).toBe('SMS reaches 2 of 3 · 1 stopped texts');
    expect(lines(checkIn('cannotTextReopened').untold)).toEqual(['Grace Mensah · Stopped texts']);
  });

  it('starts a follow-up from the countries as they are now, not as they were at the send', () => {
    const after = (state: CannotTextState) => routesAfter(seedOf(state).outs.at(-1));

    expect(after('cannotTextNotSent').closed).toEqual(CLOSED);
    expect(after('cannotTextNotSentReopened').closed).toEqual([]);
    expect(after('cannotTextNotSentCloses')).toMatchObject({ closed: [], closes: ['NG'] });
    expect(routesAfter(undefined)).toEqual({});
  });

  it('charges and sends to a group as before once To is no longer the chosen guests', () => {
    const { ticks } = draftIn('cannotTextLine');
    const coming = { kind: 'who', conditions: ['coming'], pick: 'coming' } as const;

    expect(checkOf(coming, ticks, GROUPS, undefined, CLOSED).credits).toBe(
      checkOf(coming, ticks, GROUPS).credits,
    );

    const inbox = seedOf('cannotTextCheck');
    const sent = changed(
      { ...inbox, draft: { ...draftIn('cannotTextCheck'), to: coming } },
      { kind: 'go' },
    );

    expect(sent.outs.at(-1)).not.toHaveProperty('closed');
  });

  it('leaves an audience with no closed country as it was', () => {
    const { to, ticks } = draftIn('cannotTextLine');

    expect(checkOf(to, ticks, GROUPS)).not.toHaveProperty('smsNames');
  });
});

describe('Guests we can’t text, Send invitations (sc-201616)', () => {
  it('charges the one invitation that can go by text: two parts to the United Kingdom', () => {
    const check = inviteIn('cannotTextInviteCheck');

    if (check.kind !== 'check') throw new Error('refused');
    expect(check.sms?.line).toBe('SMS reaches 1 of 3 · 2 in countries we can’t text');
    expect(check.sms?.names).toHaveLength(2);
    expect(check.credits).toBe('Texts use 18 credits. Credits after sending: 1,482.');
  });

  it('refuses with the remedy that helps: an email address, or a mobile number too', () => {
    expect(inviteIn('cannotTextInviteRefused')).toMatchObject({
      kind: 'refused',
      reason: 'None of the 3 guests can be reached. Add an email address for them in Guests.',
    });
    expect(inviteIn('cannotTextInviteMixed')).toMatchObject({
      kind: 'refused',
      reason:
        'None of the 3 guests can be reached. Add an email address or a mobile number for them in Guests.',
    });
  });

  it('turns into the refusal, sending nothing, when the last country closes on Send', () => {
    const before = seedOf('cannotTextInviteCloses');
    const after = changed(before, { kind: 'go' });

    expect(inviteIn('cannotTextInviteCloses').kind).toBe('check');
    expect(after.outs).toEqual([]);
    expect(after.draft).toMatchObject({ step: 'check', shut: true, closed: ALL_CLOSED });
  });
});

describe('Guests we can’t text, Who it reached (sc-201616)', () => {
  it('says Not sent with the country, each guest in one group', () => {
    const sent = seedOf('cannotTextNotSent');

    expect(whoOf(sent, 'cannotText', 'new', GROUPS).reach).toMatchObject({ reached: 2, of: 4 });
    expect(peopleIn(sent)).toEqual({
      Bounced: [
        'Tola Bakare · Email · Bounced · This address doesn’t exist (5.1.1) · SMS · Not sent · Texts to Nigeria are unavailable',
      ],
      'Can’t be told': [
        'Sade Okafor · Email · No email address · SMS · Not sent · Texts to Nigeria are unavailable',
      ],
      Reached: [
        'Ryan Cole · Email · Delivered · 09:41 · SMS · Not sent · Texts to the United States are unavailable',
        'Grace Mensah · Email · Delivered · 09:41 · SMS · Delivered · 09:42',
      ],
    });
  });

  it('says Failed with 21408 when Twilio refused it, the SMS-only guest under Failed', () => {
    const { Failed, Bounced } = peopleIn(seedOf('cannotTextFailed'));

    expect(Failed).toEqual([
      'Sade Okafor · Email · No email address · SMS · Failed · Texts to Nigeria are unavailable (21408)',
    ]);
    expect(Bounced?.[0]).toContain('SMS · Failed · Texts to Nigeria are unavailable (21408)');
  });

  it('never offers Try SMS instead or a phone number to a guest whose country is closed', () => {
    const { waiting } = whoOf(seedOf('cannotTextNotSent'), 'cannotText', 'new', GROUPS);

    expect(waiting.flatMap((one) => one.fixes)).not.toContain('trySms');
    expect(waiting.flatMap((one) => one.fixes)).not.toContain('addPhone');
  });

  it('offers Try SMS instead again once their country is open, each Not sent line kept', () => {
    const open = seedOf('cannotTextNotSentReopened');
    const { waiting } = whoOf(open, 'cannotText', 'new', GROUPS);

    expect(peopleIn(open)).toEqual(peopleIn(seedOf('cannotTextNotSent')));
    expect(waiting.map((one) => [one.name, ...one.fixes])).toEqual([
      ['Tola Bakare', 'trySms', 'fixEmail', 'tellWhatsApp', 'toldInPerson'],
      ['Sade Okafor', 'trySms', 'addEmail', 'tellWhatsApp', 'toldInPerson'],
    ]);
  });

  it('texts nobody by itself; the host’s own Send by SMS goes, and uses its credits', () => {
    const open = seedOf('cannotTextNotSentReopened');
    expect(open.texted ?? {}).toEqual({});

    const sent = changed(open, { kind: 'textSms', id: 'ct-sade', thread: 'new' });

    expect(sent.balance).toBeLessThan(open.balance);
    expect(peopleIn(sent)['In progress']).toEqual([
      'Sade Okafor · Email · No email address · SMS · Not sent · Texts to Nigeria are unavailable · SMS · Sent · 09:41',
    ]);
  });

  it('counts them for a text in a resend once their country is open', () => {
    const sms = { email: false, sms: true, whatsApp: false };
    const texts = (state: CannotTextState) =>
      resendOf(seedOf(state), 'new', sms, GROUPS, 'cannotText').texts;

    expect(texts('cannotTextNotSent')).toBe(0);
    expect(texts('cannotTextNotSentReopened')).toBe(2);
  });

  it('leaves them out of a resend by text once their country closes again', () => {
    const sms = { email: false, sms: true, whatsApp: false };

    expect(
      resendOf(seedOf('cannotTextNotSentCloses'), 'new', sms, GROUPS, 'cannotText'),
    ).toMatchObject({
      waiting: 2,
      count: 0,
      texts: 0,
      credits: 0,
      cant: [
        'Tola Bakare · Texts to Nigeria are unavailable',
        'Sade Okafor · Texts to Nigeria are unavailable',
      ],
    });
  });

  it('refuses Send by SMS when the country closed while it was open: nothing sent, no credits', () => {
    const open = seedOf('cannotTextNotSentCloses');
    const refused = changed(open, { kind: 'textSms', id: 'ct-sade', thread: 'new' });
    const { waiting } = whoOf(refused, 'cannotText', 'new', GROUPS);

    expect(refused.balance).toBe(open.balance);
    expect(refused.texted ?? {}).toEqual({});
    expect(waiting.flatMap((one) => one.fixes)).not.toContain('trySms');
  });

  it('counts a guest marked as told, in the pane and in the row alike', () => {
    const marked = changed(seedOf('cannotTextNotSent'), {
      kind: 'toldInPerson',
      id: 'ct-sade',
      thread: 'new',
    });
    expect(whoOf(marked, 'cannotText', 'new', GROUPS).reach.reached).toBe(3);
    expect(rowOf(marked, 'new', GROUPS).line).toContain('Reached 3 of 4');
  });

  it('sends an ordinary message to the page when the last country closes, its texts Not sent', () => {
    const [out] = changed(seedOf('cannotTextCloses'), { kind: 'go' }).outs;

    expect(out).toMatchObject({ closed: ALL_CLOSED, stage: 'countdown' });
    const sent = changed(
      changed(changed(seedOf('cannotTextCloses'), { kind: 'go' }), {
        kind: 'stage',
        from: 'countdown',
        to: 'sending',
      }),
      { kind: 'stage', from: 'sending', to: 'sent' },
    );

    expect(whoOf(sent, 'cannotText', 'new', GROUPS).reach.reached).toBe(0);
    expect(peopleIn(sent)['Can’t be told']).toHaveLength(3);
  });

  it('can resend by email to a guest whose text could not go', () => {
    const closed = seedOf('cannotTextNobody');
    const sent = changed(
      changed(changed(closed, { kind: 'go' }), {
        kind: 'stage',
        from: 'countdown',
        to: 'sending',
      }),
      { kind: 'stage', from: 'sending', to: 'sent' },
    );
    const email = { email: true, sms: false, whatsApp: false };

    expect(resendOf(sent, 'new', email, GROUPS, 'cannotText')).toMatchObject({
      count: 2,
      cant: ['Tola Bakare · Address is bouncing'],
    });
    expect(resendOf(sent, 'new', { ...email, email: false, sms: true }, GROUPS).count).toBe(0);
  });
});

it('names the country that closes while the check is open', () => {
  expect(shutsNote(CLOSED, ALL_CLOSED)).toContain('texts to the United Kingdom become');
  expect(shutsNote([], ['NG'])).toContain('texts to Nigeria become');
});

it('lists every state in its own group of the demo', () => {
  const group = MESSAGES_PAGES.find((one) => one.name === 'Guests we can’t text (sc-201616)');

  expect(group?.states.map((one) => one.to)).toEqual(
    CANNOT_TEXT_STATES.map((one) => `${MESSAGES_AT}?state=${one.key}`),
  );
});

describe('Guests we can’t text, Make live (sc-201616)', () => {
  const draft = sampleEvent('evt-draft-4');
  const offerIn = (state: MakeLiveState) => {
    const offer = draft == null ? null : offerOf(draft, state);

    if (offer == null) throw new Error(`${state} makes no offer`);

    return offer;
  };

  it('charges and reminds only the guest a text can go to', () => {
    const offer = offerIn('makeLiveCannotText');

    expect(offer).toMatchObject({ count: 3, reached: 3, texts: [18] });
    expect(offer.routes?.line?.line).toBe('SMS reaches 1 of 3 · 2 in countries we can’t text');
    expect(costOf(offer).credits).toBe('Texts use 18 credits. Credits after sending: 232.');
    expect(offer.reminders).toBe(36);
  });

  it('says nothing about credits or reminders when the one guest goes by email alone', () => {
    const offer = offerIn('makeLiveCannotTextOne');

    expect(offer.reached).toBe(1);
    expect(offer.routes?.line?.line).toBe('SMS reaches 0 of 1 · 1 in a country we can’t text');
    expect(costOf(offer)).toMatchObject({ credits: null, reminders: null, tick: null });
  });

  it('reaches nobody once every country is closed, by itself or as Send them is pressed', () => {
    expect(offerIn('makeLiveCannotTextNobody')).toMatchObject({
      reached: 0,
      routes: { onlyEmailHelps: true },
    });
    expect(lines(offerIn('makeLiveCannotTextMixed').routes?.line?.names)?.slice(0, 2)).toEqual([
      'Joaquín Ruiz · No email address · No phone number',
      'Ryan Cole · No email address · Texts to the United States are unavailable',
    ]);
    expect(offerIn('makeLiveCannotTextCloses').reached).toBe(1);
    expect(draft == null ? null : closedOfferOf(draft, 'makeLiveCannotTextCloses')).toMatchObject({
      reached: 0,
    });
  });
});
