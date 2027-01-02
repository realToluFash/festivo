import {
  ApiError,
  ApiUnreachableError,
  type GuestMessageCheck,
  type GuestMessageDelivery,
  type GuestMessageRow,
  type ShownCondition,
} from '@soirely/api-client';
import {
  NotReached,
  TOKEN_CLOSE,
  TOKEN_OPEN,
  byGuest,
  formatEventClock,
  formatEventMoment,
  formatReceiptMoment,
  numberFormat,
  rowWhen,
} from '@soirely/domain';
import { createInstance, type TFunction } from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

import {
  ALL_GUESTS,
  BLANK,
  countOf,
  quickWho,
  whoKey,
  answerFor,
  cantBeTold,
  checkLine,
  draftLine,
  countedFor,
  deliveryLines,
  firstOver,
  followAudience,
  followFoot,
  headLine,
  reachedHeaderLine,
  inputOf,
  latestAsks,
  heldTitle,
  messageTitle,
  missedBy,
  namesChannels,
  reachLinesOf,
  rowLine,
  sendFailed,
  sendKey,
  messageRequest,
  sendProblem,
  sentMessageTime,
  takesPress,
  answering,
  WAITING,
  toWords,
  channelPressHandler,
  toggled,
  unloadedOf,
  waitingWords,
} from './guestMessages.ts';
import { receiptLinesOf } from './receiptLines.ts';

const t = ((key: string, values: Record<string, unknown> = {}) =>
  [key, ...Object.values(values).filter((value) => value != null)].join(
    ' ',
  )) as unknown as TFunction;

const EN = { locale: 'en' };

describe('the time below a sent host message (sc-176555)', () => {
  const timeZone = 'America/Los_Angeles';
  const now = new Date('2026-12-15T09:00:00Z');
  const sent = (sentAt: string, wentAt: string | null = null) => ({
    state: 'sent' as const,
    goesAt: null,
    sentAt,
    wentAt,
  });

  it.each(['en', 'es', 'fr'])('writes only the 24-hour clock for today in %s', (locale) => {
    const at = '2026-12-15T08:30:00Z';

    expect(rowWhen(at, now, locale, timeZone)).toBe('00:30');
    expect(sentMessageTime(sent(at), now, timeZone, locale)).toBe('00:30');
  });

  it('keeps the date for yesterday in the event zone even on the same UTC day', () => {
    const message = sent('2026-12-15T05:04:00Z');

    expect(sentMessageTime(message, now, timeZone, 'en')).toMatch(/^Dec 14.*21:04$/);
    expect(sentMessageTime(message, now, timeZone, 'es')).toMatch(/^14 dic.*21:04$/);
    expect(sentMessageTime(message, now, 'UTC', 'en')).toBe('05:04');
  });

  it('keeps the date at 23:50 on the previous day in the event zone', () => {
    const at = '2026-12-15T07:50:00Z';

    expect(sentMessageTime(sent(at, at), now, timeZone, 'en')).toMatch(/^Dec 14.*23:50$/);
  });

  it('uses the day line’s send day and keeps the countdown clock across midnight', () => {
    const message = sent('2026-12-15T07:59:55Z', '2026-12-15T08:00:05Z');

    expect(sentMessageTime(message, now, timeZone, 'en')).toBe('23:59');
  });
});

describe('the subtitle above the nobody-left receipt (sc-174692)', () => {
  const invitation = {
    audience: 'all',
    conditions: null,
    kind: 'invitation',
    state: 'sent',
    sentAt: '2026-10-12T08:59:50Z',
    wentAt: '2026-10-12T09:00:00Z',
    goesAt: null,
    people: 3,
  } as const;
  const zone = 'Africa/Lagos';

  it('names the original audience and channels and shows when it went in the event zone', () => {
    expect(reachedHeaderLine(t, { ...invitation, channels: ['email', 'sms'] }, zone, 'en')).toBe(
      'eventMessages.toAll · eventMessages.email and eventMessages.sms · Mon, Oct 12, 10:00',
    );
  });

  it.each([
    [[], 'eventMessages.toAll · Mon, Oct 12, 10:00'],
    [['email'], 'eventMessages.toAll · eventMessages.email · Mon, Oct 12, 10:00'],
    [
      ['email', 'sms'],
      'eventMessages.toAll · eventMessages.email and eventMessages.sms · Mon, Oct 12, 10:00',
    ],
  ] as const)('names only the channels a held send has told people by: %j', (toldBy, line) => {
    expect(
      reachedHeaderLine(
        t,
        { ...invitation, channels: ['email', 'sms', 'whatsapp'], toldBy: [...toldBy] },
        zone,
        'en',
      ),
    ).toBe(line);
  });

  it('shows the page label and time for a send without channels or a separate dispatch time', () => {
    expect(reachedHeaderLine(t, { ...invitation, channels: [], wentAt: null }, zone, 'en')).toBe(
      'eventMessages.toAll · eventMessages.headOnTheirPage · Mon, Oct 12, 09:59',
    );
  });
});

describe('the two-digit hour on Messages clocks (sc-179451)', () => {
  const zone = 'Africa/Lagos';
  const now = new Date('2026-12-15T10:00:00Z');
  const nativeParts = Intl.DateTimeFormat.prototype.formatToParts;
  const nativeFormat = Object.getOwnPropertyDescriptor(
    Intl.DateTimeFormat.prototype,
    'format',
  )?.get;

  beforeEach(() => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockImplementation(function (
      this: Intl.DateTimeFormat,
      moment,
    ) {
      const parts = nativeParts.call(this, moment);

      return this.resolvedOptions().locale.startsWith('es')
        ? parts.map((part) =>
            part.type === 'hour' ? { ...part, value: String(Number(part.value)) } : part,
          )
        : parts;
    });
    const prototype = Intl.DateTimeFormat.prototype as { format: unknown };
    vi.spyOn(prototype, 'format', 'get').mockImplementation(function (
      this: Intl.DateTimeFormat,
    ): Intl.DateTimeFormat['format'] {
      if (!this.resolvedOptions().locale.startsWith('es')) return nativeFormat?.call(this);

      return (moment) =>
        this.formatToParts(moment)
          .map((part) => part.value)
          .join('');
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['2026-12-14T23:30:00Z', '2026-12-13T23:30:00Z', '00:30'],
    ['2026-12-15T08:05:00Z', '2026-12-14T08:05:00Z', '09:05'],
  ])('writes %s with a padded hour in Spanish', (today, yesterday, padded) => {
    const locale = 'es';
    const sent = (sentAt: string) => ({
      state: 'sent' as const,
      goesAt: null,
      wentAt: null,
      sentAt,
    });

    expect(rowWhen(today, now, locale, zone)).toBe(padded);
    expect(formatReceiptMoment(yesterday, zone, locale)).toBe(`14 dic, ${padded}`);
    expect(sentMessageTime(sent(today), now, zone, locale)).toBe(padded);
    expect(sentMessageTime(sent(yesterday), now, zone, locale)).toBe(`14 dic, ${padded}`);
    expect(
      receiptLinesOf(
        [{ id: 'receipt', state: 'bounced', reason: null, code: null, at: yesterday }],
        true,
        zone,
        locale,
        t,
      )[0]?.line,
    ).toBe(`eventMessages.stateBounced · 14 dic, ${padded}`);
    expect(formatEventClock(today, zone, locale)).toBe(padded);
    expect(formatEventMoment(today, zone, locale)).toBe(`mar, 15 dic, ${padded}`);
  });

  it('keeps 09:00 for a text waiting for morning', () => {
    expect(waitingWords(t, 'es')).toBe('eventMessages.waitingUntil 09:00');
  });

  it('keeps the weekday, date and French Canadian separator', () => {
    const locale = 'fr-CA';
    expect(rowWhen('2026-12-15T00:33:00Z', now, locale, zone)).toBe('01 h 33');
    expect(rowWhen('2026-12-14T11:00:00Z', now, locale, zone)).toBe('lun.');
    expect(rowWhen('2026-12-03T11:00:00Z', now, locale, zone)).toBe('3 déc.');
  });
});

const refusal = (status: number, violations: { propertyPath: string; code?: string }[] = []) =>
  new ApiError({
    type: 'about:blank',
    title: 'Said by the API',
    status,
    violations: violations.map(({ propertyPath, code = 'invalid' }) => ({
      propertyPath,
      code,
      message: `about ${propertyPath}`,
    })),
  });

const reachPeopleOf = (deliveries: readonly GuestMessageDelivery[]) =>
  byGuest(deliveries).map((told) => ({
    name: told[0]?.name ?? '',
    lines: reachLinesOf(t, told, String, namesChannels(deliveries), EN),
  }));

describe('what To sends (sc-32077)', () => {
  it('sends All guests, and each other choice as the web’s condition', () => {
    const written = { ...BLANK, message: 'Hello' };

    expect(inputOf(written)).toEqual({
      audience: 'all',
      subject: null,
      message: 'Hello',
      channels: ['email'],
    });
    expect(inputOf({ ...written, to: quickWho('coming') })).toMatchObject({
      audience: 'conditions',
      conditions: [{ type: 'coming' }],
    });
    expect(inputOf({ ...written, to: quickWho('notReplied'), subject: '  ' })).toMatchObject({
      audience: 'conditions',
      conditions: [{ type: 'notReplied' }],
      subject: null,
    });
    expect(inputOf({ ...written, to: { kind: 'chosen', ids: ['g1', 'g2'] } })).toMatchObject({
      audience: 'chosen',
      guestIds: ['g1', 'g2'],
    });
    expect(
      inputOf({
        ...written,
        to: {
          kind: 'conditions',
          pick: 'saved:a1',
          conditions: [{ type: 'coming' }, { type: 'inGroup', groupId: null }],
        },
      }),
    ).toMatchObject({
      audience: 'conditions',
      conditions: [{ type: 'coming' }, { type: 'inGroup', groupId: null }],
    });
  });
});

describe('whoKey', () => {
  it('keys All guests and the quick picks by their names, whatever they were picked from', () => {
    expect(whoKey(ALL_GUESTS)).toBe('all');
    expect(whoKey({ kind: 'conditions', pick: 'saved:a1', conditions: [{ type: 'coming' }] })).toBe(
      'coming',
    );
  });

  it('keys Guests who… by its conditions in any order, and chosen guests by their ids', () => {
    const one = whoKey({
      kind: 'conditions',
      pick: 'who',
      conditions: [{ type: 'coming' }, { type: 'hasMobile' }],
    });
    const other = whoKey({
      kind: 'conditions',
      pick: 'who',
      conditions: [{ type: 'hasMobile' }, { type: 'coming' }],
    });

    expect(one).toBe(other);
    expect(countOf({ kind: 'chosen', ids: ['g1', 'g2'] }, {})).toBe(2);
    expect(countOf(quickWho('coming'), { coming: 96 })).toBe(96);
  });
});

describe('Try again after a lost answer (sc-32077)', () => {
  let minted = 0;
  const mint = () => `key-${(minted += 1)}`;

  it('keeps the key for the same message and takes a new one for a changed one', () => {
    const written = { ...BLANK, message: 'Parking is at the back' };
    const first = sendKey(null, written, mint);

    expect(sendKey(first, { ...written }, mint).key).toBe(first.key);
    expect(sendKey(first, { ...written, to: quickWho('coming') }, mint).key).not.toBe(first.key);
    expect(sendKey(first, { ...written, message: 'Changed' }, mint).key).not.toBe(first.key);
  });

  it('keeps the key for a Schedule retried after a lost answer, and not for another time (sc-3963)', () => {
    const written = { ...BLANK, message: 'Parking is at the back' };
    const at = '2026-12-05T18:00:00Z';
    const first = sendKey(null, written, mint, at);

    expect(sendKey(first, { ...written }, mint, at).key).toBe(first.key);
    expect(sendKey(first, written, mint, '2026-12-05T19:00:00Z').key).not.toBe(first.key);
    expect(sendKey(first, written, mint).key).not.toBe(first.key);
  });
});

describe('a refused check or Send (sc-32077)', () => {
  it('reads no answer as lost', () => {
    for (const error of [new TypeError('x'), new NotReached(), new ApiUnreachableError('down')])
      expect(sendProblem(error)).toEqual({ kind: 'lost' });
  });

  it('reads a choice that reaches nobody, with conditions or an event with no guests', () => {
    expect(
      sendProblem(refusal(422, [{ propertyPath: 'conditions', code: 'nobody_matches' }])),
    ).toEqual({ kind: 'nobody' });
    expect(sendProblem(refusal(422, [{ propertyPath: 'audience', code: 'no_guests' }]))).toEqual({
      kind: 'nobody',
    });
  });

  it('puts a field’s 422 on its field, and says the rest over the composer', () => {
    expect(sendProblem(refusal(422, [{ propertyPath: 'message' }]))).toEqual({
      kind: 'fields',
      message: 'about message',
    });
    expect(sendProblem(refusal(403))).toMatchObject({ line: 'failRole' });
    expect(sendProblem(refusal(404))).toMatchObject({ line: 'failDeleted' });
    expect(sendProblem(refusal(409))).toMatchObject({ line: null, said: 'Said by the API' });
    expect(sendProblem(refusal(500))).toMatchObject({ line: 'failRefused' });
  });
});

describe('a Send to {count} people that fails keeps the check (sc-134695)', () => {
  const said = (error: unknown) => sendFailed(sendProblem(error), t);

  it('greys the check only while the press waits on Soirely', () => {
    expect(answering(WAITING)).toBe(true);
    expect(answering({ notSent: 'eventMessages.sendOffline' })).toBe(false);
    expect(answering(undefined)).toBe(false);
  });

  it('says Not sent. Check your connection when the press never reaches Soirely', () => {
    expect(said(new NotReached())).toEqual({ kind: 'notSent', words: 'eventMessages.sendOffline' });
  });

  it('says the refusals the app words, Soirely’s own conflict, and Try again in a moment for the rest', () => {
    expect(said(refusal(403))).toEqual({ kind: 'notSent', words: 'eventMessages.failRole' });
    expect(said(refusal(404))).toEqual({ kind: 'notSent', words: 'eventMessages.failDeleted' });
    expect(said(refusal(409))).toEqual({ kind: 'notSent', words: 'Said by the API' });
    expect(said(refusal(500))).toEqual({ kind: 'notSent', words: 'eventMessages.failRefused' });
  });

  it('keeps today’s answer for nobody matching and for a refused subject or message', () => {
    expect(said(refusal(422, [{ propertyPath: 'audience', code: 'no_guests' }]))).toEqual({
      kind: 'nobody',
    });
    expect(said(refusal(422, [{ propertyPath: 'message' }]))).toMatchObject({ kind: 'fields' });
  });

  it('sends a press repeated with nothing changed under the same key, so the message goes once', () => {
    const written = { ...BLANK, message: 'Parking is at the back' };
    const first = sendKey(null, written, () => 'first');

    expect(sendKey(first, { ...written }, () => 'second').key).toBe('first');
  });
});

describe('the limits (sc-32077)', () => {
  it('lets 150 and 10,000 code points through, and not one more', () => {
    const at = { ...BLANK, subject: ` ${'👍'.repeat(150)} `, message: 'a'.repeat(10_000) };

    expect(firstOver(at)).toBeNull();
    expect(firstOver({ ...at, subject: 'a'.repeat(151) })).toBe('subject');
    expect(firstOver({ ...at, message: 'a'.repeat(10_001) })).toBe('message');
    expect(firstOver({ ...at, subject: 'a'.repeat(151), message: 'a'.repeat(10_001) })).toBe(
      'subject',
    );
  });
});

describe('the line a phone’s check shows for To (sc-126757, qa3’s #131502)', () => {
  const words = ((key: string) =>
    ({
      'eventMessages.headEmail': 'Email',
      'eventMessages.sms': 'SMS',
      'eventMessages.whatsApp': 'WhatsApp',
    })[key] ?? key) as unknown as TFunction;

  it('folds To, its chip and what is ticked into one line, as the demo has it', () => {
    expect(checkLine(words, 'To Coming · 96', ['email', 'sms'], 'en')).toBe(
      'To Coming · 96 · Email and SMS',
    );
    expect(checkLine(words, 'To All guests · 96', ['email', 'sms', 'whatsapp'], 'en')).toBe(
      'To All guests · 96 · Email, SMS and WhatsApp',
    );
  });

  it('names only who it goes to when nothing is ticked', () => {
    expect(checkLine(words, 'To Coming · 96', [], 'en')).toBe('To Coming · 96');
  });
});

describe('the row of a message still being written (sc-155983)', () => {
  const words = ((key: string, values?: Record<string, unknown>) =>
    ({
      'eventMessages.toAudience': `To ${String(values?.audience)}`,
      'eventMessages.notSentYet': 'not sent yet',
    })[key] ?? key) as unknown as TFunction;

  it('starts with To, as a sent row and the demo do', () => {
    expect(draftLine(words, 'Choose guests · 1')).toBe('To Choose guests · 1 · not sent yet');
  });
});

describe('the head of an opened message (sc-117928)', () => {
  const words = ((key: string, values?: Record<string, unknown>) =>
    ({
      'eventMessages.toAll': 'To all guests',
      'eventMessages.email': 'Email',
      'eventMessages.guests': `${String(values?.count)} guests`,
      'eventMessages.headEmail': 'Email',
      'eventMessages.sms': 'SMS',
      'eventMessages.whatsApp': 'WhatsApp',
      'eventMessages.headOnTheirPage': 'on their page',
      'eventMessages.headToldBy': `on their page · told by ${String(values?.channels)}`,
      'eventMessages.scheduled': 'Scheduled',
      'eventMessages.cancelledTag': 'Cancelled',
      'eventMessages.notSentTooLate': 'Not sent: too late',
    })[key] ?? key) as unknown as TFunction;
  const sent = {
    audience: 'all' as const,
    conditions: null,
    state: 'sent' as const,
    people: 96,
    channels: ['email' as const],
  };
  const head = (standing: Partial<Parameters<typeof headLine>[1]>, locale = 'en') =>
    headLine(words, { ...sent, ...standing }, locale);

  it.each([
    [['email'], '2 guests · on their page · told by Email'],
    [['sms'], '2 guests · on their page · told by SMS'],
    [['email', 'sms'], '2 guests · on their page · told by Email and SMS'],
    [['email', 'sms', 'whatsapp'], '2 guests · on their page · told by Email, SMS and WhatsApp'],
    [[], '2 guests · on their page'],
  ] as const)('shows the opened change count and page line for %j', (channels, line) => {
    expect(head({ kind: 'change', people: 2, channels: [...channels] })).toBe(line);
  });

  it.each([
    ['every notice held', [], 'on their page'],
    ['Email gone and both paid channels held', ['email'], 'on their page · told by Email'],
    ['the first text gone too', ['email', 'sms'], 'on their page · told by Email and SMS'],
  ] as const)('names a paid channel only once it told someone, with %s', (_, toldBy, page) => {
    expect(
      head({ people: 64, channels: ['email', 'sms', 'whatsapp'], toldBy: [...toldBy] }),
    ).toMatch(new RegExp(`· 64 · ${page}$`));
  });

  it('keeps the original channel without the guest count after the only recipient is removed', () => {
    expect(
      head({
        kind: 'change',
        people: 1,
        changeAudience: { kind: 'link', name: null, mixed: false, gone: true },
      }),
    ).toBe('on their page · told by Email');
  });

  it.each([
    [1, 1, false],
    [1, 1, true],
    [4, 4, false],
    [4, 4, true],
    [1, 0, false],
    [1, 0, true],
  ])(
    'uses the original change audience of %i with %i remaining and channels %s',
    (people, followUpRecipients, toldByChannels) => {
      const translate = vi.fn(words);
      const channels: Parameters<typeof headLine>[1]['channels'] = toldByChannels
        ? ['email', 'sms']
        : [];
      const receipt = {
        ...sent,
        kind: 'change' as const,
        channels,
        people,
        followUpRecipients,
        noRecipientsLeft: followUpRecipients === 0,
      };

      headLine(translate as unknown as TFunction, receipt, 'en');

      if (toldByChannels) {
        expect(translate).toHaveBeenCalledWith('eventMessages.headToldBy', {
          count: people,
          channels: 'Email and SMS',
        });
      } else {
        expect(translate).toHaveBeenCalledWith('eventMessages.headOnTheirPage', { count: people });
      }
    },
  );

  it.each([
    ['one channel', ['email'], 'To all guests · 96 · on their page · told by Email'],
    ['two', ['email', 'sms'], 'To all guests · 96 · on their page · told by Email and SMS'],
    [
      'all three',
      ['email', 'sms', 'whatsapp'],
      'To all guests · 96 · on their page · told by Email, SMS and WhatsApp',
    ],
    ['none', [], 'To all guests · 96 · on their page'],
    [
      'after Send without WhatsApp with SMS ticked',
      ['email', 'sms'],
      'To all guests · 96 · on their page · told by Email and SMS',
    ],
    ['after Send by email only', ['email'], 'To all guests · 96 · on their page · told by Email'],
    [
      'written on the web with SMS and WhatsApp and sent from the app with Send now',
      ['email', 'sms', 'whatsapp'],
      'To all guests · 96 · on their page · told by Email, SMS and WhatsApp',
    ],
  ] as const)('names the channels it went by, %s', (_name, channels, line) => {
    expect(head({ channels: [...channels] })).toBe(line);
  });

  it('opens with Email ticked and sends what is ticked, nothing ticked included', () => {
    expect(inputOf({ ...BLANK, message: 'Hello' }).channels).toEqual(['email']);
    expect(inputOf({ ...BLANK, message: 'Hello', channels: [] }).channels).toEqual([]);
  });

  it('keeps the chips in their order whatever order they are ticked in', () => {
    expect(toggled(toggled(['email'], 'whatsapp'), 'sms')).toEqual(['email', 'sms', 'whatsapp']);
    expect(toggled(['email', 'sms'], 'email')).toEqual(['sms']);
  });

  it('applies two presses before a redraw and starts from the restored channels after Undo', () => {
    const original = ['email'] as const;
    const change = vi.fn();
    const press = channelPressHandler(original, change);
    press('sms');
    press('whatsapp');
    expect(change.mock.calls).toEqual([[['email', 'sms']], [['email', 'sms', 'whatsapp']]]);

    channelPressHandler(original, change)('whatsapp');
    expect(change).toHaveBeenLastCalledWith(['email', 'whatsapp']);
  });

  it('retries a channel from the displayed selection after the parent ignored a press', () => {
    const original = ['email'] as const;
    channelPressHandler(original, () => undefined)('sms');
    const change = vi.fn();
    channelPressHandler(original, change)('sms');
    expect(change).toHaveBeenCalledWith(['email', 'sms']);
    channelPressHandler(original, change)('whatsapp');
    expect(change).toHaveBeenLastCalledWith(['email', 'whatsapp']);
  });

  it('holds Send in the check until its figures are for the channels ticked now', () => {
    expect(countedFor(['email'], ['email'])).toBe(true);
    expect(countedFor(['email'], ['email', 'sms'])).toBe(false);
    expect(countedFor(['email', 'sms'], ['email'])).toBe(false);
    expect(countedFor([], [])).toBe(true);
  });

  it('keeps only the last ask’s answer when ticks come faster than the answers', () => {
    const asks = latestAsks();
    const first = asks.ask();
    const second = asks.ask();

    expect(asks.keeps(first)).toBe(false);
    expect(asks.keeps(second)).toBe(true);

    asks.passOver();

    expect(asks.keeps(second)).toBe(false);
  });

  it('shows the figures under the chips only while they answer the ticks now', () => {
    const got = { key: 'email,sms', answer: 39 };

    expect(answerFor(got, 'email,sms')).toBe(39);
    expect(answerFor(got, 'email,sms,whatsapp')).toBeNull();
    expect(answerFor(got, null)).toBeNull();
    expect(answerFor(null, 'email,sms')).toBeNull();
  });

  it('counts one guest as 1, many in the reader’s language, and the ten seconds by the check', () => {
    expect(head({ people: 1 })).toBe('To all guests · 1 · on their page · told by Email');
    expect(head({ people: 1200 })).toBe('To all guests · 1,200 · on their page · told by Email');
    expect(head({ state: 'countdown', people: 3, toldBy: ['email'] })).toBe(
      'To all guests · 3 · on their page · told by Email',
    );
  });

  it.each([
    ['Scheduled', 'scheduled', 'To all guests · Scheduled'],
    ['Cancelled', 'cancelled', 'To all guests · Cancelled'],
    ['too late', 'too_late', 'To all guests · Not sent: too late'],
    ['matched nobody', 'nobody_matched', 'To all guests'],
  ] as const)('carries no count on a message that never went: %s', (_name, state, line) => {
    expect(head({ state, people: null, channels: ['email', 'sms'] })).toBe(line);
  });
});

describe('a sent message in the list (sc-32077)', () => {
  const row: GuestMessageRow = {
    id: 'm1',
    kind: 'message',
    subject: null,
    firstLine: `${TOKEN_OPEN}date${TOKEN_CLOSE} {as typed}`,
    audience: 'conditions',
    conditions: [{ type: 'coming' }],
    channels: ['email'],
    sentBy: 'Amina',
    sentAt: '2026-11-29T09:00:00Z',
    reached: 3,
    deliveries: 5,
    sending: false,
    follows: null,
    state: 'sent',
    goes: 'countdown',
    goesAt: null,
    sendsAt: null,
    countdownShownAt: null,
    wentAt: '2026-11-29T09:00:10Z',
    people: 5,
    paused: false,
    tooLateAfterHours: 48,
    cancelledBy: null,
    reason: null,
    endedAt: null,
    version: 1,
  };

  it('is named by its first line, a token as its word and a typed brace kept', () => {
    expect(messageTitle(t, row)).toBe('eventMessages.token.date {as typed}');
  });

  it('names a change told by what changed, or by how many changes (sc-4330)', () => {
    expect(messageTitle(t, { ...row, kind: 'change', changes: ['startTime'] })).toBe(
      'tellGuests.changeOne tellGuests.item.startTime',
    );
    expect(messageTitle(t, { ...row, kind: 'change', changes: ['startTime', 'venue'] })).toBe(
      'tellGuests.changeMany 2',
    );
  });

  it('titles what waits for credits by the cue, the automatic send or the message (sc-201663)', () => {
    const waiting = {
      id: 'd1',
      guestId: null,
      guestName: 'Kemi Adebayo',
      channel: 'sms' as const,
      messageId: null,
      automatic: null,
      cue: null,
    };
    const title = (one: Partial<Parameters<typeof heldTitle>[1]>) =>
      heldTitle(t, { ...waiting, ...one }, [row], (name) => name.toUpperCase());

    expect(title({ cue: 'Speeches' })).toBe('Speeches');
    expect(title({ automatic: 'reminders' })).toBe('eventMessages.held.fromAutomatic REMINDERS');
    expect(title({ messageId: 'm1' })).toBe(messageTitle(t, row));
    expect(title({ messageId: 'gone' })).toBe('');
  });

  it('says whom it went to, how far it got and how many it missed', () => {
    expect(toWords(t, row)).toBe('eventMessages.toAudience eventMessages.coming');
    expect(rowLine(t, row)).toContain('eventMessages.reached 3 5');
    expect(missedBy(row)).toBe(2);
    expect(missedBy({ ...row, sending: true })).toBe(0);
    expect(rowLine(t, { ...row, sending: true })).toContain('eventMessages.reachedSoFar 3 5');
  });

  it('replaces the count only once every original recipient is off the guest list', () => {
    expect(rowLine(t, { ...row, reached: 0, deliveries: 0, noRecipientsLeft: true })).toContain(
      'eventMessages.noRecipientsLeft',
    );
    expect(rowLine(t, { ...row, reached: 0, deliveries: 1, noRecipientsLeft: false })).toContain(
      'eventMessages.reached 0 1',
    );
  });

  it('shows an address only where the API gave one', () => {
    const delivery = {
      guestId: 'g1',
      name: 'Kofi',
      channel: 'email' as const,
      state: 'bounced' as const,
      reason: null,
      code: '5.1.1',
      at: null,
    };

    expect(deliveryLines(t, delivery, String, EN)).toEqual(['eventMessages.doesntExist (5.1.1)']);
    expect(deliveryLines(t, { ...delivery, address: 'kofi@example.com' }, String, EN)).toContain(
      'kofi@example.com',
    );
  });
});

describe('Who it reached, by email and by text (sc-105367)', () => {
  const email = {
    guestId: 'g1',
    name: 'Chidi Okonkwo',
    channel: 'email' as const,
    state: 'delivered' as const,
    reason: null,
    code: null,
    at: '09:41',
  };
  const text = { ...email, channel: 'sms' as const };
  const linesOf = (deliveries: GuestMessageDelivery[]) =>
    reachPeopleOf(deliveries).map((person) => [
      person.name,
      ...person.lines.map((line) => [line.word, ...line.details]),
    ]);
  const marksOf = (deliveries: GuestMessageDelivery[]) =>
    reachPeopleOf(deliveries).flatMap((person) => person.lines.map((line) => line.mark));

  it('leaves an email-only message as it was: no channel named, one line a person', () => {
    expect(linesOf([email, { ...email, guestId: 'g2', name: 'Ana' }])).toEqual([
      ['Chidi Okonkwo', ['eventMessages.stateDelivered', '09:41']],
      ['Ana', ['eventMessages.stateDelivered', '09:41']],
    ]);
  });

  it('puts a guest’s text beside their email, each line naming its channel', () => {
    expect(linesOf([email, text])).toEqual([
      [
        'Chidi Okonkwo',
        ['eventMessages.email · eventMessages.stateDelivered', '09:41'],
        ['eventMessages.sms · eventMessages.stateDelivered', '09:41'],
      ],
    ]);
  });

  it('a text still sending sets Sending… beside its channel, as the demo sets a status under way', () => {
    expect(linesOf([{ ...text, state: 'queued', at: null }])).toEqual([
      ['Chidi Okonkwo', ['eventMessages.sms', 'eventMessages.stateQueued']],
    ]);
  });

  it.each([
    ['sent', 'eventMessages.stateSent'],
    ['delivered', 'eventMessages.stateDelivered'],
  ] as const)('a text %s reads as the web’s state', (state, word) => {
    expect(linesOf([{ ...text, state, at: null }])).toEqual([
      ['Chidi Okonkwo', [`eventMessages.sms · ${word}`]],
    ]);
  });

  it.each([
    ['number_not_in_use', '30005', 'eventMessages.smsNumberNotInUse 30005'],
    ['number_cannot_receive_texts', '30006', 'eventMessages.smsNumberCannotReceiveTexts 30006'],
    ['phone_off', '30003', 'eventMessages.smsPhoneOff 30003'],
    ['blocked_by_network', '30007', 'eventMessages.smsBlockedByNetwork 30007'],
    ['no_reason_given', '30008', 'eventMessages.smsNoReasonGivenCode 30008'],
    ['no_reason_given', '21610', 'eventMessages.smsNoReasonGivenCode 21610'],
    ['no_reason_given', null, 'eventMessages.smsNoReasonGiven'],
  ] as const)('a text failed as %s with code %s says why', (reason, code, why) => {
    const deliveries = [email, { ...text, state: 'bounced' as const, reason, code, at: null }];

    expect(linesOf(deliveries)).toEqual([
      [
        'Chidi Okonkwo',
        ['eventMessages.email · eventMessages.stateDelivered', '09:41'],
        ['eventMessages.sms · eventMessages.receipt.failed', why],
      ],
    ]);
    expect(marksOf(deliveries)).toEqual(['delivered', 'bounced']);
  });

  it('a number that stopped texts, by keyword or by the switch, is Not sent: Stopped texts, beside the optout slash', () => {
    const stopped = [
      { ...text, state: 'not_sent' as const, reason: 'opted_out' as const, at: null },
    ];

    expect(linesOf(stopped)).toEqual([
      [
        'Chidi Okonkwo',
        ['eventMessages.sms · eventMessages.stateNotSent', 'eventMessages.stoppedTexts'],
      ],
    ]);
    expect(marksOf(stopped)).toEqual(['optout']);
  });

  it('an email to a guest who unsubscribed draws the optout slash too', () => {
    expect(marksOf([{ ...email, state: 'not_sent', reason: 'opted_out', at: null }])).toEqual([
      'optout',
    ]);
  });

  it('a text to a guest with no phone number reads SMS, then No phone number in the detail type with no time, beside the grey dash', () => {
    const noPhone = [
      email,
      {
        ...text,
        state: 'not_sent' as const,
        reason: 'no_address' as const,
        at: '2026-11-28T09:41:00Z',
        address: null,
      },
    ];

    expect(linesOf(noPhone)).toEqual([
      [
        'Chidi Okonkwo',
        ['eventMessages.email · eventMessages.stateDelivered', '09:41'],
        ['eventMessages.sms', 'eventMessages.noPhone'],
      ],
    ]);
    expect(marksOf(noPhone)).toEqual(['delivered', 'none']);
  });

  it.each([
    ['failed', null, 'eventMessages.smsNoReasonGiven'],
    ['failed', '21211', 'eventMessages.smsNoReasonGivenCode 21211'],
    ['provider_blocked', null, 'eventMessages.smsNoReasonGiven'],
    ['provider_blocked', '21211', 'eventMessages.smsNoReasonGivenCode 21211'],
  ] as const)(
    'a text tried as %s with code %s and never handed over reads SMS · Failed beside the bounced cross, never Not sent or an email’s words',
    (reason, code, why) => {
      const deliveries = [email, { ...text, state: 'not_sent' as const, reason, code, at: null }];

      expect(linesOf(deliveries)).toEqual([
        [
          'Chidi Okonkwo',
          ['eventMessages.email · eventMessages.stateDelivered', '09:41'],
          ['eventMessages.sms · eventMessages.receipt.failed', why],
        ],
      ]);
      expect(marksOf(deliveries)).toEqual(['delivered', 'bounced']);
    },
  );

  it('a failed text a member with guests.manage reads gives why, then when, then the number', () => {
    expect(
      linesOf([
        {
          ...text,
          state: 'bounced',
          reason: 'number_not_in_use',
          code: '30005',
          at: '21:03',
          address: '+44 7700 900123',
        },
      ]),
    ).toEqual([
      [
        'Chidi Okonkwo',
        [
          'eventMessages.sms · eventMessages.receipt.failed',
          'eventMessages.smsNumberNotInUse 30005',
          '21:03',
          '+44 7700 900123',
        ],
      ],
    ]);
  });

  it('a text waiting for credits is Held, and its sent state once it goes', () => {
    const held = { ...text, state: 'queued' as const, held: 'credits' as const, at: null };

    expect(linesOf([held])).toEqual([
      ['Chidi Okonkwo', ['eventMessages.sms · eventMessages.heldForCredits']],
    ]);
    expect(linesOf([{ ...held, state: 'sent', held: null }])).toEqual([
      ['Chidi Okonkwo', ['eventMessages.sms · eventMessages.stateSent']],
    ]);
  });

  it('a status report read again while the message is open changes only that guest’s text line', () => {
    const before = [email, { ...text, state: 'sent' as const, at: null }];
    const after = [
      email,
      { ...text, state: 'bounced' as const, reason: 'phone_off' as const, code: '30003', at: null },
    ];

    expect(linesOf(after)).toEqual([
      [
        'Chidi Okonkwo',
        linesOf(before)[0]?.[1],
        ['eventMessages.sms · eventMessages.receipt.failed', 'eventMessages.smsPhoneOff 30003'],
      ],
    ]);
  });

  it('a text sent too late reads as the web’s Not sent: too late', () => {
    expect(linesOf([{ ...text, state: 'not_sent', reason: 'too_late', at: null }])).toEqual([
      ['Chidi Okonkwo', ['eventMessages.sms · eventMessages.notSentTooLate']],
    ]);
  });

  it('a text whose credits were given back after 24 hours reads Not sent: stopped after 24 hours, with no time (sc-127811)', () => {
    expect(
      linesOf([{ ...text, state: 'not_sent', reason: 'stopped_after_24h', at: '18:25' }]),
    ).toEqual([['Chidi Okonkwo', ['eventMessages.sms · eventMessages.notSentStoppedAfterADay']]]);
  });
});

describe('Who it reached, by WhatsApp with no text (sc-129828)', () => {
  const whatsApp = {
    guestId: 'g1',
    name: 'Chidi Okonkwo',
    channel: 'whatsapp' as const,
    state: 'sent' as const,
    reason: null,
    code: null,
    at: '18:20',
    address: '+44 7700 900123',
  };
  const linesOf = (deliveries: GuestMessageDelivery[]) =>
    reachPeopleOf(deliveries).flatMap((person) =>
      person.lines.map((line) => [line.mark, line.word, ...line.details]),
    );

  it.each([
    ['sent', 'sent', 'eventMessages.stateSent'],
    ['delivered', 'delivered', 'eventMessages.stateDelivered'],
    ['read', 'delivered', 'eventMessages.stateRead'],
  ] as const)(
    'a WhatsApp message %s names its channel and keeps its time, with no number',
    (state, mark, word) => {
      expect(linesOf([{ ...whatsApp, state }])).toEqual([
        [mark, `eventMessages.whatsApp · ${word}`, '18:20'],
      ]);
    },
  );

  it('a WhatsApp message that bounced reads Failed beside the bounced cross, with no time, code or number', () => {
    expect(linesOf([{ ...whatsApp, state: 'bounced', code: '131026', at: '18:25' }])).toEqual([
      ['bounced', 'eventMessages.whatsApp · eventMessages.receipt.failed'],
    ]);
  });

  it.each([
    ['no_whatsapp_consent', 'eventMessages.stateNotSent'],
    ['too_late', 'eventMessages.notSentTooLate'],
    ['stopped_after_24h', 'eventMessages.notSentStoppedAfterADay'],
  ] as const)(
    'a WhatsApp message not sent (%s) has no time after it, as on the web',
    (reason, word) => {
      const [line] = linesOf([{ ...whatsApp, state: 'not_sent', reason, at: '18:25' }]);

      expect(line?.slice(0, 2)).toEqual(['notsent', `eventMessages.whatsApp · ${word}`]);
      expect(line).not.toContain('18:25');
    },
  );

  it.each(['failed', null, 'bouncing', 'complained', 'unsubscribed', 'provider_blocked'] as const)(
    'a WhatsApp message Soirely tried and could not send (%s) reads Failed beside the bounced cross, with nothing after it (sc-132216)',
    (reason) => {
      expect(linesOf([{ ...whatsApp, state: 'not_sent', reason, at: '18:25' }])).toEqual([
        ['bounced', 'eventMessages.whatsApp · eventMessages.receipt.failed'],
      ]);
    },
  );

  it.each([
    ['opted_out', 'optout', 'eventMessages.stoppedWhatsApp'],
    ['no_whatsapp_consent', 'notsent', 'eventMessages.hasNotAgreedWhatsApp'],
  ] as const)(
    'a WhatsApp message not sent (%s) gives its WhatsApp reason, never an email one (sc-132216)',
    (reason, mark, why) => {
      expect(linesOf([{ ...whatsApp, state: 'not_sent', reason, at: null }])).toEqual([
        [mark, 'eventMessages.whatsApp · eventMessages.stateNotSent', why],
      ]);
    },
  );

  it('shows a missing WhatsApp number without a delivery status', () => {
    expect(linesOf([{ ...whatsApp, state: 'not_sent', reason: 'no_address', at: null }])).toEqual([
      ['none', 'eventMessages.whatsApp', 'eventMessages.noPhone'],
    ]);
  });

  it('an email Soirely could not send still reads We could not send this email (sc-132216)', () => {
    const email = {
      guestId: 'g1',
      name: 'Chidi Okonkwo',
      channel: 'email' as const,
      state: 'not_sent' as const,
      reason: 'failed' as const,
      code: null,
      at: null,
      address: 'chidi@example.com',
    };

    expect(linesOf([email])).toEqual([
      [
        'bounced',
        'eventMessages.receipt.failed',
        'eventMessages.couldNotSendEmail',
        'chidi@example.com',
      ],
    ]);
  });

  it('an email that bounced beside it still reads Bounced, its reason and its time', () => {
    const email = {
      guestId: 'g1',
      name: 'Chidi Okonkwo',
      channel: 'email' as const,
      state: 'bounced' as const,
      reason: null,
      code: '5.1.1',
      at: '18:21',
    };

    expect(linesOf([email, { ...whatsApp, state: 'bounced', at: null }])).toEqual([
      ['bounced', 'eventMessages.stateBounced', 'eventMessages.doesntExist (5.1.1)', '18:21'],
      ['bounced', 'eventMessages.whatsApp · eventMessages.receipt.failed'],
    ]);
  });
});

describe('who the check can’t tell, by the channels ticked (sc-114844, on qa4’s #118739)', () => {
  it('reads a WhatsApp-only guest by WhatsApp’s reasons, as the web does', () => {
    const check = {
      cantBeTold: [
        {
          guestId: 'g1',
          name: 'Ada Obi',
          reason: 'no_whatsapp_consent',
          reasons: [{ channel: 'whatsapp', reason: 'no_whatsapp_consent' }],
          smsOff: false,
        },
        {
          guestId: 'g2',
          name: 'Bea Cruz',
          reason: 'no_address',
          reasons: [{ channel: 'whatsapp', reason: 'no_address' }],
          smsOff: true,
        },
      ],
    } as unknown as GuestMessageCheck;

    expect(cantBeTold(check, t)).toEqual([
      'Ada Obi · eventMessages.hasNotAgreedWhatsApp',
      'Bea Cruz · eventMessages.noPhone · eventMessages.smsIsOff',
    ]);
  });
});

describe('a follow-up under a message sent to guests (sc-129290)', () => {
  const first: GuestMessageRow = {
    id: 'm1',
    kind: 'message',
    subject: 'Parking',
    firstLine: 'Parking is behind the hall',
    audience: 'all',
    conditions: null,
    channels: ['email'],
    sentBy: 'Amina',
    sentAt: '2026-11-29T09:00:00Z',
    reached: 4,
    deliveries: 7,
    sending: false,
    follows: null,
    state: 'sent',
    goes: 'countdown',
    goesAt: null,
    sendsAt: null,
    countdownShownAt: null,
    wentAt: '2026-11-29T09:00:10Z',
    people: 7,
    paused: false,
    tooLateAfterHours: 48,
    cancelledBy: null,
    reason: null,
    endedAt: null,
    version: 1,
  };
  const followUp: GuestMessageRow = {
    ...first,
    id: 'm2',
    subject: null,
    firstLine: 'The gate opens at six',
    audience: 'chosen',
    follows: 'm1',
    sentAt: '2026-11-30T09:00:00Z',
    reached: 2,
  };

  it('names the message it follows and no audience of its own, so it goes to whom that one went and not to a guest added since', () => {
    const input = inputOf(
      {
        to: quickWho('coming'),
        subject: '',
        message: 'The gate opens at six',
        channels: ['email'],
      },
      'm1',
    );

    expect(input).toEqual({
      audience: 'all',
      follows: 'm1',
      subject: null,
      message: 'The gate opens at six',
      channels: ['email'],
    });
    expect(input).not.toHaveProperty('conditions');
    expect(input).not.toHaveProperty('guestIds');
  });

  it('keeps a new message free of follows', () => {
    expect(inputOf({ ...BLANK, message: 'Hello' })).not.toHaveProperty('follows');
  });

  it('takes a fresh key for the same words written as a follow-up', () => {
    const written = { ...BLANK, message: 'Hello' };
    const alone = sendKey(null, written, () => 'a');

    expect(sendKey(alone, written, () => 'b', null, 'm1').key).toBe('b');
  });

  it('reads a sent follow-up’s row as any sent row: the first message’s audience, the follow-up’s own reach', () => {
    expect(rowLine(t, followUp, first)).toBe('eventMessages.toAll · eventMessages.reached 2 7');
  });

  it('turns Write a follow-up off while the newest message is in its ten seconds, on as they end', () => {
    expect(followFoot(first, { state: 'countdown' }, true)).toBe('off');
    expect(followFoot({ state: 'countdown' }, { state: 'countdown' }, true)).toBe('off');
    expect(followFoot(first, { state: 'sent' }, true)).toBe('on');
    expect(followFoot(first, first, true)).toBe('on');
  });

  it.each(['scheduled', 'cancelled', 'too_late', 'nobody_matched'] as const)(
    'has none under a message that has not gone: %s',
    (state) => {
      expect(followFoot({ state }, { state }, true)).toBe('none');
      expect(followFoot({ state }, { state }, false)).toBe('none');
    },
  );

  it('gives a member who only reads sc-3957’s line at a sent message’s foot', () => {
    expect(followFoot(first, first, false)).toBe('readOnly');
    expect(followFoot(first, { state: 'countdown' }, false)).toBe('readOnly');
  });

  it('locks To to the first message’s audience and how many it went to', () => {
    expect(followAudience(t, first, 7, 'en').chip).toBe('eventMessages.allGuests\u00a0·\u00a07');
    expect(
      followAudience(t, { audience: 'conditions', conditions: [{ type: 'notReplied' }] }, 1, 'en')
        .chip,
    ).toBe('eventMessages.hasntReplied\u00a0·\u00a01');
  });

  it.each([
    [
      'en',
      en,
      'To',
      'To ',
      'Guests who… Has an email address',
      'Guests who… Is in group: ',
      'Email',
    ],
    [
      'es',
      es,
      'Para',
      'Para: ',
      'Invitados que… Tiene correo electrónico',
      'Invitados que… Está en el grupo: ',
      'correo electrónico',
    ],
    [
      'fr',
      fr,
      'À',
      'À : ',
      'Invités qui… A une adresse e-mail',
      'Invités qui… Fait partie du groupe : ',
      'e-mail',
    ],
    [
      'pt',
      pt,
      'Para',
      'Para: ',
      'Convidados que… Tem endereço de e-mail',
      'Convidados que… Está no grupo: ',
      'e-mail',
    ],
  ] as const)(
    'keeps the audience label outside both locked chips and includes it in the %s check',
    async (locale, translation, label, checkPrefix, emailWords, groupWords, email) => {
      const words = await createInstance().init({
        lng: locale,
        resources: { [locale]: { translation } },
      });
      const name = 'The bride’s cousins, aunts and uncles from Lagos and Bristol';
      const cases = [
        [{ type: 'hasEmail' }, emailWords],
        [
          { type: 'inGroup', groupId: 'family', group: { name, deleted: false } },
          `${groupWords}${name}`,
        ],
      ] as const;

      expect(words('eventMessages.to')).toBe(label);
      for (const [condition, description] of cases) {
        const audience = followAudience(
          words,
          { audience: 'conditions', conditions: [condition] },
          6,
          locale,
        );

        expect(audience.chip).toBe(`${description}\u00a0·\u00a06`);
        expect(checkLine(words, audience.to, ['email'], locale)).toBe(
          `${checkPrefix}${description}\u00a0·\u00a06 · ${email}`,
        );
      }

      const [, [group, groupDescription]] = cases;
      expect(
        followAudience(words, { audience: 'conditions', conditions: [group] }, 0, locale).chip,
      ).toBe(groupDescription);
    },
  );

  it.each([
    ['en', en, 'Guests who… Is coming · Has an email address · Has a mobile number', '12,345'],
    [
      'fr',
      fr,
      'Invités qui… Vient · A une adresse e-mail · A un numéro de portable',
      numberFormat('fr').format(12_345),
    ],
  ] as const)(
    'joins only the last dot to the count of a wrapping %s audience (sc-199213)',
    async (locale, translation, description, count) => {
      const words = await createInstance().init({
        lng: locale,
        resources: { [locale]: { translation } },
      });
      const conditions: ShownCondition[] = [
        { type: 'coming' },
        { type: 'hasEmail' },
        { type: 'hasMobile' },
      ];
      const audience = followAudience(
        words,
        { audience: 'conditions', conditions },
        12_345,
        locale,
      );

      expect(audience.chip).toBe(`${description}\u00a0·\u00a0${count}`);
      expect(audience.to.endsWith(`\u00a0·\u00a0${count}`)).toBe(true);
    },
  );

  it('keeps all guests’ and chosen guests’ counts with their dot (sc-199213)', () => {
    const chosen = followAudience(t, { audience: 'chosen', conditions: null }, 3, 'en');
    expect(chosen.chip).toBe('eventMessages.chooseGuests\u00a0·\u00a03');
    expect(chosen.to).toBe('eventMessages.toAudience eventMessages.chooseGuests\u00a0·\u00a03');
    expect(followAudience(t, first, 142, 'en').chip).toBe(
      'eventMessages.allGuests\u00a0·\u00a0142',
    );
  });

  it('drops the count and its separator once nobody is left, and shows it again when one is restored (sc-191106)', () => {
    const group = {
      audience: 'conditions' as const,
      conditions: [
        {
          type: 'inGroup' as const,
          groupId: 'family',
          group: { name: 'Cousins', deleted: false },
        },
      ],
    };

    expect(followAudience(t, first, 0, 'en').chip).toBe('eventMessages.allGuests');
    expect(followAudience(t, group, 0, 'en').chip).not.toContain('·');
    expect(followAudience(t, group, 0, 'en').to).not.toContain('·');
    expect(followAudience(t, group, 1, 'en').chip).toMatch(/\u00a0·\u00a01$/u);
  });

  it('shows only the audience in the chip for a removed or erased guest', () => {
    const change = {
      ...first,
      kind: 'change',
      audience: 'chosen',
      changeAudience: { kind: 'link', name: null, mixed: false, gone: true },
    } as const;
    const translate = vi.fn(t);

    expect(followAudience(translate, change, 1, 'en').chip).toBe('tellGuests.goneAudience');
    expect(translate).toHaveBeenCalledWith('tellGuests.goneAudience');
  });

  describe.each(['en', 'es', 'fr', 'pt'] as const)('locked change follow-ups in %s', (locale) => {
    it.each([
      ['startTime', 'tellGuests.chipInvited', null, false, false],
      ['calledOff', 'eventMessages.allGuests', null, false, false],
      ['resumed', 'tellGuests.chipPaused', null, false, false],
      ['tables', 'tellGuests.chipTables', null, false, false],
      ['menu', 'tellGuests.chipMenu', null, false, false],
      ['venue', 'tellGuests.chipEach', null, true, false],
      ['link', null, 'Dr. Ada Obi', false, false],
      ['link', 'tellGuests.goneAudience', null, false, true],
    ] as const)(
      'keeps the original %s audience (%s) as recipients leave',
      async (kind, key, name, mixed, gone) => {
        const translations = { en, es, fr, pt };
        const words = createInstance();
        await words.init({
          lng: locale,
          fallbackLng: false,
          resources: { [locale]: { translation: translations[locale] } },
        });
        if (key != null) expect(words.exists(key)).toBe(true);
        expect(words.exists('eventMessages.toAudience')).toBe(true);
        const label = key == null ? name : words.t(key);
        const change = {
          ...first,
          kind: 'change',
          changeAudience: { kind, name, mixed, ...(gone ? { gone: true as const } : {}) },
        } as const;
        const remaining = kind === 'link' ? 1 : 12_345;

        for (const count of [remaining, 0]) {
          const chip =
            gone || count === 0
              ? label
              : `${label}\u00a0·\u00a0${numberFormat(locale).format(count)}`;
          expect(followAudience(words.t, change, count, locale)).toEqual({
            chip,
            to: words.t('eventMessages.toAudience', { audience: chip }),
          });
        }
      },
    );
  });
});

describe('a list To could not read (sc-31556, #148975)', () => {
  const none = { saved: false, guests: false };

  it('is not loaded while its read failed and nothing is held for it', () => {
    expect(unloadedOf({ saved: true, guests: true }, { saved: null, guests: null })).toEqual([
      'saved',
      'guests',
    ]);
  });

  it('leaves the not-loaded state once a read succeeds, or a list read earlier is held', () => {
    const book = { audiences: [], groups: [] };

    expect(unloadedOf(none, { saved: book, guests: [] })).toEqual([]);
    expect(unloadedOf({ saved: true, guests: true }, { saved: book, guests: [] })).toEqual([]);
    expect(unloadedOf(none, { saved: null, guests: null })).toEqual([]);
  });
});

describe('retrying a follow-up after Cancel replaced its check', () => {
  it.each(['countdown', 'later'] as const)(
    'retries %s with the original request after a newer press',
    async (goes) => {
      const sendGuestMessage = vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue({ id: 'message' });
      const client = { sendGuestMessage };
      const at = goes === 'later' ? '2026-12-20T19:00:00Z' : null;
      const written = {
        ...BLANK,
        message: 'Parking is round the back',
        channels: ['sms', 'email'] as const,
      };
      const key = sendKey(null, written, () => 'parking', at, 'first', ['sms']);
      const input = {
        ...inputOf(written, 'first'),
        goes,
        ...(at == null ? {} : { at }),
        rates: 'quote-1',
        without: ['sms' as const],
      };
      const parking = messageRequest(client, 'event', input, key.key);
      await expect(parking.attempt()).rejects.toThrow('offline');

      const newer = { ...written, message: 'Gates open at six' };
      const newerKey = sendKey(key, newer, () => 'gates', null, 'first');
      await messageRequest(
        client,
        'event',
        { ...inputOf(newer, 'first'), goes: 'countdown' },
        newerKey.key,
      ).attempt();

      await parking.attempt();
      expect(sendGuestMessage).toHaveBeenNthCalledWith(1, 'event', input, 'parking');
      expect(sendGuestMessage).toHaveBeenNthCalledWith(
        2,
        'event',
        expect.objectContaining({ message: newer.message }),
        'gates',
      );
      expect(sendGuestMessage).toHaveBeenNthCalledWith(3, 'event', input, 'parking');
      expect(sendKey(key, written, () => 'changed delivery', at, 'first').key).toBe(
        'changed delivery',
      );
    },
  );
});

describe('a press on a draft that has not been drawn again (sc-203546)', () => {
  it('takes the first of two quick presses and no other', () => {
    const taken = { current: null };
    const draft = { written: BLANK };

    expect([1, 2, 3].map(() => takesPress(taken, draft))).toEqual([true, false, false]);
  });

  it('takes the next press once the draft has changed', () => {
    const taken = { current: null };
    const draft = { written: BLANK };

    takesPress(taken, draft);

    expect(takesPress(taken, { ...draft })).toBe(true);
  });
});
