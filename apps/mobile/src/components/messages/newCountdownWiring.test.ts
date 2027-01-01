import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

import type { GuestMessageDetails, GuestMessageRow } from '@soirely/api-client';
import {
  conversationsOf,
  countdownNow,
  countdownShows,
  followUpRecipientCount,
  forgetCountdowns,
} from '@soirely/domain';
import { createInstance } from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import en from '../../i18n/locales/en.json';
import { arrivalFocusKey } from '../../kit/focusAtZero.ts';
import {
  confirmNewMessage,
  conversationMessage,
  followAudience,
  followUpsWithConfirmed,
  headLine,
  keepSentNew,
  messagePeople,
  messageTitle,
  rowLine,
  rowsWithNewMessages,
  sendingAfterCountdown,
} from '../../kit/guestMessages.ts';
import { keepsNewCountdown } from './keepsNewCountdown.ts';

const page = readFileSync(new URL('./EventMessages.tsx', import.meta.url), 'utf8');
const unsent = readFileSync(new URL('./Unsent.tsx', import.meta.url), 'utf8');
const t = await createInstance().init({ lng: 'en', resources: { en: { translation: en } } });
const sentAt = '2026-12-15T09:00:00Z';
const answer: GuestMessageDetails = {
  id: 'band',
  kind: 'message',
  subject: 'Band call at five',
  firstLine: 'The band plays in the garden.',
  message: '\nThe band plays in the garden.\nCome by five.',
  audience: 'conditions',
  conditions: [{ type: 'coming' }],
  channels: ['email', 'sms'],
  people: 12,
  reached: 0,
  sending: false,
  follows: null,
  state: 'countdown',
  goes: 'countdown',
  goesAt: '2026-12-15T09:00:20Z',
  sendsAt: '2026-12-15T09:00:20Z',
  countdownShownAt: null,
  wentAt: null,
  sentAt,
  sentBy: 'Host',
  paused: false,
  tooLateAfterHours: 24,
  cancelledBy: null,
  reason: null,
  endedAt: null,
  version: 1,
  guestIds: [],
  deliveries: [],
  told: {},
  textable: [],
  updated: {},
};

afterEach(() => {
  forgetCountdowns();
  vi.useRealTimers();
});

describe('New’s countdown (sc-176552)', () => {
  it.each([
    ['Band call at five', 'Band call at five'],
    [null, 'The band plays in the garden.'],
  ])(
    'uses the send answer and then the read for the same heading with subject %s',
    (subject, title) => {
      const countdown = { ...answer, subject };
      const read = { ...countdown, countdownShownAt: '2026-12-15T09:00:02Z', version: 2 };
      const sent = { ...read, state: 'sent' as const, sendsAt: null };
      const previous = { ...sent, id: 'previous', subject: 'Previous message' };

      for (const [detail, expected] of [
        [null, countdown],
        [previous, countdown],
        [read, read],
        [sent, sent],
      ] as const) {
        const message = conversationMessage(detail, answer.id, [countdown]);
        expect(message).toBe(expected);
        if (message == null) throw new Error('The open conversation has no message');
        expect(messageTitle(t, message)).toBe(title);
        expect(headLine(t, message, 'en')).toBe(
          'To Coming · 12 · on their page · told by Email and SMS',
        );
      }
    },
  );

  it('keeps the recipient chip steady while the conversation read is pending', () => {
    const read = { ...answer, countdownShownAt: '2026-12-15T09:00:02Z', version: 2 };
    const chipOf = (detail: GuestMessageDetails | null) => {
      const message = conversationMessage(detail, answer.id, [answer]);
      if (message == null) throw new Error('The open conversation has no message');
      return followAudience(t, message, messagePeople(message), 'en').chip;
    };

    expect(chipOf(null)).toBe('Coming\u00a0·\u00a012');
    expect(chipOf(read)).toBe(chipOf(null));
    const left = { ...read, state: 'sent' as const, sendsAt: null, followUpRecipients: 10 };
    expect(
      followAudience(t, left, followUpRecipientCount(left, messagePeople(left)), 'en').chip,
    ).toBe('Coming\u00a0·\u00a010');
    expect(page).toContain('const followPeople = messagePeople(conversation);');
    expect(page).toMatch(
      /followAudience\(\s*t,\s*shown,\s*followCount,\s*currentLocale\(\),?\s*\)/u,
    );
    expect(page).toContain('<FollowLine count={followCount} />');
    expect(page).toContain('const followTo = audience?.chip ??');
  });

  it('feeds the selected message to the conversation heading', () => {
    expect(page).toContain(
      'newWent(answer.id, answer.message, answer.goesAt != null, requestKey, countdownFocus);',
    );
    expect(page).toMatch(
      /conversationMessage\(\s*detail,\s*openId,\s*newMessages,\s*open\?\.kind === 'message' && openConversation\?\.first\.state === 'sent'\s*\? open\.newCountdown\s*:\s*undefined,\s*\)/,
    );
    expect(page).toContain('const shown = conversation == null ? null : asShown(conversation);');
    expect(page).toContain('messageTitle(t, shown)');
    expect(page).toContain('headLine(t, shown, currentLocale())');
  });

  it('supplies the tablet’s sending group before the list reads it and then uses its live row', () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T09:00:02Z') });
    countdownShows(answer);
    const beforeRead = rowsWithNewMessages(null, [answer]);
    const [conversation] = conversationsOf(beforeRead);
    expect(conversation?.first.id).toBe(answer.id);
    expect(conversation?.newest.state).toBe('countdown');
    expect(messageTitle(t, conversation!.first)).toBe('Band call at five');
    expect(countdownNow(conversation!.newest)).toEqual({ sending: false, count: 10 });
    vi.advanceTimersByTime(3000);
    const listed: GuestMessageRow = {
      ...answer,
      people: null,
      countdownShownAt: '2026-12-15T09:00:04Z',
      sendsAt: '2026-12-15T09:00:14Z',
      deliveries: 0,
    };
    expect(countdownNow(listed)).toEqual({ sending: false, count: 7 });
    expect(rowsWithNewMessages([listed], [answer])).toEqual([listed]);
    const sent = { ...listed, state: 'sent' as const, sendsAt: null, deliveries: 12 };
    expect(rowsWithNewMessages([sent], [answer])).toEqual([sent]);
    expect(page).toContain(
      'phone ? newMessages.filter((one) => one.follows != null) : newMessages',
    );
    expect(page).toContain("const showListRows = list.kind === 'loaded' || rows.length > 0;");
    expect(page).toContain("!showListRows && list.kind === 'loading'");
    expect(page).toContain('{showListRows && (');
    expect(page).toContain("listed.filter((one) => sectionOf(one) === 'sending').map(itemOf)");
    expect(page).toContain(
      "<CountedRow message={row} beside={selected && open?.kind === 'message'}>",
    );
  });

  it('replaces the known countdown with the confirmed sent row until the list loads', () => {
    const delivery = {
      guestId: 'one',
      name: null,
      channel: 'email',
      state: 'delivered',
      reason: null,
      code: null,
      at: sentAt,
    } as const;
    const confirmed: GuestMessageDetails = {
      ...answer,
      state: 'sent',
      sendsAt: null,
      reached: 1,
      deliveries: [delivery, { ...delivery, channel: 'sms' }],
      untold: [{ guestId: 'two', name: null }],
    };
    const pending = [answer];
    expect(confirmNewMessage(pending, answer)).toBe(pending);
    expect(confirmNewMessage(pending, { ...confirmed, id: 'another' })).toBe(pending);
    const known = confirmNewMessage(pending, confirmed);

    expect(rowsWithNewMessages(null, known)).toEqual([
      expect.objectContaining({ id: answer.id, state: 'sent', reached: 1, deliveries: 2 }),
    ]);
    expect(conversationMessage(answer, answer.id, known)).toBe(confirmed);
    expect(conversationMessage(null, answer.id, known)).toBe(confirmed);
    const listed: GuestMessageRow = { ...confirmed, reached: 2, deliveries: 2 };
    const previous = { ...listed, id: 'previous' };
    expect(rowsWithNewMessages([previous], known)).toEqual([
      expect.objectContaining({ id: answer.id, state: 'sent', reached: 1, deliveries: 2 }),
      previous,
    ]);
    const loaded = [listed, previous];
    expect(rowsWithNewMessages(loaded, known)).toBe(loaded);
  });

  it('renders the available tablet row above the existing list failure during retries', () => {
    const listColumn = page.slice(page.indexOf('const listColumn ='), page.indexOf('const mini ='));
    expect(page).toContain('setNewMessages((was) => confirmNewMessage(was, found));');
    expect(page).toMatch(/const items =\s*list.kind === 'loaded'[\s\S]*?: listed.map\(itemOf\);/);
    expect(listColumn).toMatch(
      /<RowList items=\{items\} gutter=\{10\} \/>[\s\S]*?\{list.kind === 'failed' && \(\s*<Failed/,
    );
    expect(listColumn).toMatch(
      /if \(!showListRows\) setList\(\{ kind: 'loading' \}\);\s*again\(\);/,
    );
  });
});

describe('a reread confirms an unconfirmed follow-up went (sc-185392)', () => {
  const countdown = { ...answer, follows: 'dinner', people: 2 };
  const delivery = {
    guestId: 'one',
    name: null,
    channel: 'email',
    state: 'delivered',
    reason: null,
    code: null,
    at: sentAt,
  } as const;
  const confirmed: GuestMessageDetails = {
    ...countdown,
    state: 'sent',
    sendsAt: null,
    wentAt: countdown.sendsAt,
    reached: 1,
    version: 2,
    deliveries: [delivery],
    untold: [{ guestId: 'two', name: null }],
  };

  it('replaces the countdown row with the sent preview before the list reloads', () => {
    const listed: GuestMessageRow = { ...countdown, deliveries: 0 };
    const rows = rowsWithNewMessages([listed], [confirmed]);

    expect(rows).toEqual([
      expect.objectContaining({ id: countdown.id, state: 'sent', reached: 1, deliveries: 2 }),
    ]);
    expect(rowLine(t, rows[0]!)).toContain('Reached 1 of 2');
  });

  it('keeps the sent row when the list already has a newer receipt', () => {
    const listed: GuestMessageRow = { ...confirmed, deliveries: 2, reached: 2, version: 3 };
    const rows = [listed];

    expect(rowsWithNewMessages(rows, [confirmed])).toBe(rows);
  });

  it('replaces the countdown in the conversation with the confirmed receipt', () => {
    const followUps = followUpsWithConfirmed([countdown], [confirmed]);

    expect(followUps).toEqual([confirmed]);
  });

  it('keeps the loaded sent follow-up when an older confirmation still exists', () => {
    const loaded = {
      ...confirmed,
      reached: 2,
      version: 3,
      deliveries: [delivery, { ...delivery, guestId: 'two' }],
      untold: [],
    };

    expect(followUpsWithConfirmed([loaded], [confirmed])).toEqual([loaded]);
  });
});

describe('New’s list reads sent before its open conversation (sc-180450)', () => {
  it.each([
    ['Band call at five', 'Band call at five'],
    [null, 'The band plays in the garden.'],
  ])('keeps the heading and Done row stable with subject %s', (subject, title) => {
    vi.useFakeTimers({ now: new Date('2026-12-15T09:00:02Z') });
    const countdown = { ...answer, subject };
    countdownShows(countdown);
    const pending = [countdown];
    const headingOf = (message: GuestMessageDetails | null) =>
      message == null ? null : [messageTitle(t, message), headLine(t, message, 'en')];
    const heading = headingOf(conversationMessage(null, countdown.id, pending));
    expect(heading).toEqual([title, 'To Coming · 12 · on their page · told by Email and SMS']);

    vi.advanceTimersByTime(10_000);
    const sent = { ...countdown, state: 'sent' as const, sendsAt: null, reached: 12 };
    const listed = [
      { ...sent, deliveries: 12 },
      { ...sent, id: 'older', deliveries: 12 },
    ];
    const states = new Map(listed.map((row) => [row.id, row.state]));
    const remaining = pending.filter((message) => keepsNewCountdown(message, states, null));
    expect(remaining).toEqual([]);

    const sending = conversationMessage(null, countdown.id, remaining, countdown);
    expect(headingOf(sending)).toEqual(heading);
    expect(sending).toBe(countdown);
    expect(countdownNow(countdown)).toEqual({ sending: true });

    const before = conversationsOf(rowsWithNewMessages(listed, remaining));
    expect(before.map((row) => row.id)).toEqual([countdown.id, 'older']);
    const selected = before.find((row) => row.first.id === countdown.id);
    expect(selected?.newest.state).toBe('sent');
    expect(rowLine(t, selected!.newest)).toContain('Reached 12 of 12');

    const confirmed = conversationMessage(sent, countdown.id, remaining, countdown);
    expect(confirmed).toBe(sent);
    expect(headingOf(confirmed)).toEqual(heading);
    expect(
      conversationsOf(rowsWithNewMessages(listed, confirmNewMessage(remaining, sent))),
    ).toEqual(before);
  });

  it('keeps the Done row when a retry reports the original send as still in progress', () => {
    const done: GuestMessageRow = {
      ...answer,
      state: 'sent',
      sendsAt: null,
      deliveries: 12,
      reached: 12,
      version: 2,
    };
    const sending = { ...done, reached: 0, sending: true };
    const countdown = { ...answer, deliveries: 0 };

    for (const retry of [countdown, sending]) {
      const row = keepSentNew(retry, done);
      expect(row).toBe(done);
      expect(rowLine(t, row)).toContain('Reached 12 of 12');
    }

    const newer = { ...sending, version: 3 };
    const other = { ...sending, id: 'another' };
    expect(keepSentNew(newer, done)).toBe(newer);
    expect(keepSentNew(other, done)).toBe(other);
    expect(keepSentNew(sending, undefined)).toBe(sending);
  });

  it('keeps the detail pending until its own completed read and rejects a regression after that', () => {
    const sending = { ...answer, state: 'sent' as const, sending: true, sendsAt: null };
    const sent = { ...sending, sending: false, reached: 12 };

    expect(keepSentNew(sending, undefined)).toBe(sending);
    expect(keepSentNew(sent, undefined)).toBe(sent);
    expect(keepSentNew(sending, sent)).toBe(sent);
  });

  it('retries an expired countdown or a sent message still sending', () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T09:00:02Z') });
    countdownShows(answer);
    expect(sendingAfterCountdown(answer)).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(sendingAfterCountdown(answer)).toBe(true);

    const sending = { ...answer, state: 'sent' as const, sending: true, sendsAt: null };
    expect(sendingAfterCountdown(sending)).toBe(true);
    expect(sendingAfterCountdown({ ...sending, sending: false })).toBe(false);
  });
});

describe('focus when a New countdown opens the conversation (sc-180438)', () => {
  it('skips the heading move both before and after the New conversation read lands', () => {
    const key = `message.${answer.id}`;
    for (const waitsForHeading of [false, true]) {
      expect(arrivalFocusKey(key, false, true, waitsForHeading)).toBe('');
      expect(arrivalFocusKey(key, true, true, waitsForHeading)).toBe('');
    }
  });

  it('requests pane heading focus once after switching to a conversation whose details arrive late', () => {
    const other = { ...answer, id: 'other' };
    const paneArrival = (openId: string, detail: GuestMessageDetails) =>
      arrivalFocusKey(
        `message.${openId}`,
        conversationMessage(detail, openId, []) != null,
        false,
        true,
      );

    const previous = paneArrival(other.id, other);
    expect(previous).not.toBe('');
    expect(paneArrival(answer.id, other)).toBe('');
    const arrived = paneArrival(answer.id, answer);
    expect(arrived).not.toBe('');
    expect(arrived).not.toBe(previous);
    expect(paneArrival(answer.id, { ...answer, version: 2 })).toBe(arrived);
  });

  it('keeps the regular heading arrival when the host opens a sent conversation from the list', () => {
    const key = `message.${answer.id}`;
    const loaded = arrivalFocusKey(key, true, false);
    expect(loaded).not.toBe('');
    expect(loaded).not.toBe(arrivalFocusKey(key, false, false));
    expect(page).toMatch(/setOpen\(\(was\) => \(\{\s*kind: 'message',\s*id: first.id,/);
  });

  it('arms the Android focus handoff before starting the send request', () => {
    const start = page.search(/watchFocusHandoff\(\s*confirmRef\.current,\s*handoffKey,/);
    const attempt = page.indexOf(': request.attempt();', start);
    expect(start).toBeGreaterThan(0);
    expect(attempt).toBeGreaterThan(start);
    expect(page).toContain('stopFocusHandoff(countdownFocus)');
  });

  it('keeps the Cancel focus timer when the native focus handoff was unavailable', () => {
    expect(page).toMatch(
      /if \(\s*watchFocusHandoff\(\s*confirmRef\.current,\s*handoffKey,\s*\[[^\]]*\],\s*phone,\s*\)\s*\) \{\s*countdownFocus = handoffKey;/,
    );
    expect(page).toMatch(
      /if \(countdownFocus == null\) \{\s*setTimeout\(\(\) => moveScreenReaderFocus\(cancelRefOf\(id\)\.current\), SETTLED_MS\);/,
    );
  });

  it('finishes the phone countdown arrival inside its own push', () => {
    expect(page).toMatch(
      /<Pushed\s+key=\{openId \?\? sentDay\}[\s\S]*?\{countdownFocus != null && \(\s*<PushedConversationFocus key=\{countdownFocus\} move=\{focusCountdownOnArrival\} \/>\s*\)\}[\s\S]*?<\/Pushed>/,
    );
    expect(page).toContain('if (countdownFocus != null) arriveFocusHandoff(countdownFocus);');
  });

  it('uses the same focus targets before and after the New conversation read lands', () => {
    expect(page).toMatch(
      /setOpen\(\{\s*kind: 'message',\s*id,\s*openedOnCancel: counts,\s*countdownFocus,\s*newCountdown: countdown,/,
    );
    for (const message of ['pendingNew', 'shown']) {
      expect(page).toMatch(
        new RegExp(
          `cancelRef=\\{cancelRefOf\\(${message}\\.id\\)\\}\\s+countdownFocus=\\{countdownFocus\\}`,
        ),
      );
      expect(page).toMatch(
        new RegExp(
          `<HostMessage\\s+id=\\{${message}\\.id\\}\\s+key=\\{${message}\\.id\\}\\s+countdownFocus=\\{countdownFocus\\}`,
        ),
      );
    }
  });

  it('identifies the countdown text on a phone in both the pending and loaded New conversation', () => {
    for (const message of ['pendingNew', 'shown']) {
      expect(page).toMatch(
        new RegExp(
          `cancelRef=\\{cancelRefOf\\(${message}\\.id\\)\\}\\s+countdownFocus=\\{countdownFocus\\}\\s+phone=\\{phone\\}`,
        ),
      );
    }
    expect(page.replace(/\s+/g, ' ')).toContain(
      'countdownLineFocus={ phone && countdownFocus != null ? `${countdownFocus}.line` : undefined }',
    );
    expect(unsent).toMatch(/nativeID=\{countdownLineFocus\}>\s*\{t\('eventMessages.sendingIn'/);
  });

  it('skips the heading timer for an opening from New', () => {
    expect(page).toMatch(
      /const arrived = arrivalFocusKey\(\s*guestPhone \? '' : backKey,\s*focusConversationHeading \? conversation != null : detail\?\.id === openId,\s*open\?\.kind === 'message' && open\.openedOnCancel === true,\s*focusConversationHeading,\s*\);/,
    );
    expect(page).toContain("if (arrived === '' || focusPushedHeading) return undefined;");
    expect(page).toContain("{focusPushedHeading && arrived !== '' && (");
  });

  it('uses native TalkBack focus on the opened heading on Android and guards its hover fallback', () => {
    expect(page).toContain(
      "const focusConversationHeading = Platform.OS === 'android' && open?.kind === 'message';",
    );
    expect(page).toMatch(
      /if \(focusConversationHeading\) \{\s*void focusScreenReaderWithFallback\(\s*heading,\s*\(\) => \(cancelled\(\) \? null : headRef\.current\),\s*CONVERSATION_BACK_ID,\s*\);/,
    );
    expect(page).toContain(
      'backId={countdownFocus == null ? CONVERSATION_BACK_ID : `${countdownFocus}.back`}',
    );
    expect(page).toMatch(
      /key=\{focusConversationHeading \? openId : undefined\}\s*ref=\{headRef\}/,
    );
  });
});
