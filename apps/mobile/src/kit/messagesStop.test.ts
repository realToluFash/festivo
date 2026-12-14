import { ApiError } from '@soirely/api-client';
import i18next, { type TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { headLine, reachLinesOf } from './guestMessages.ts';
import {
  caughtWholeLines,
  refusesAtOnce,
  stopNotice,
  stopRefusal,
  stoppedAtOf,
} from './messagesStop.ts';

let t: TFunction;

beforeAll(async () => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  t = i18n.t.bind(i18n);
});

const refused = (code: string, status = 409, more: Record<string, unknown> = {}) =>
  new ApiError({ type: `https://soirely.com/errors/${code}`, title: 'Refused', status, ...more });

describe('a Send refused by Soirely’s stop (sc-156159)', () => {
  it('reads the stop from a 409 messages_stopped, with the problem’s stoppedAt', () => {
    expect(
      stoppedAtOf(refused('messages_stopped', 409, { stoppedAt: '2026-11-02T20:40:00Z' })),
    ).toBe('2026-11-02T20:40:00Z');
  });

  it('falls back to now when the problem names no time', () => {
    const now = new Date('2026-11-03T09:41:00Z');
    expect(stoppedAtOf(refused('messages_stopped'), () => now)).toBe(now.toISOString());
  });

  it('is no stop for any other refusal', () => {
    expect(stoppedAtOf(refused('conflict'))).toBeNull();
    expect(stoppedAtOf(refused('messages_stopped', 422))).toBeNull();
    expect(stoppedAtOf(new Error('offline'))).toBeNull();
  });

  it('refuses at once only while the stop is known', () => {
    expect(refusesAtOnce('2026-11-02T20:40:00Z')).toBe(true);
    expect(refusesAtOnce(null)).toBe(false);
    expect(refusesAtOnce(undefined)).toBe(false);
  });
});

describe('the stop’s words', () => {
  it('names the organisation and the house date with its clock in the notice', () => {
    const notice = stopNotice(t, 'Ade Events', '2026-11-02T20:40:00Z', 'en-US', 'UTC');

    expect(notice.title).toBe('Messages are stopped');
    expect(notice.body).toBe(
      'Soirely stopped messages from Ade Events to guests, staff and clients on Monday, Nov 2 at 20:40. Nothing goes by email, text or WhatsApp until Soirely lets them go again. Soirely support tells your owners why.',
    );
  });

  it('keeps the lead and the surface’s tail apart, and reads them as one', () => {
    const lead =
      'Not sent. Soirely stopped messages from Ade Events, so nothing was queued and no credits were used.';

    expect(stopRefusal(t, 'Ade Events', 'stillHere')).toEqual({
      lead,
      tail: 'Your message is still here.',
      words: `${lead} Your message is still here.`,
    });
    expect(stopRefusal(t, 'Ade Events', 'notInvited').tail).toBe(
      'Your guests stay not yet invited.',
    );
    expect(stopRefusal(t, 'Ade Events', 'copyWorks').tail).toBe('Copy link still works.');
    expect(stopRefusal(t, 'Ade Events', null)).toEqual({ lead, tail: null, words: lead });
  });

  it('says when a scheduled message was cancelled, its day with the clock, and the credits only with paid channels', () => {
    const at = { endedAt: '2026-11-02T20:40:00Z' };

    expect(
      caughtWholeLines(t, { ...at, channels: ['email', 'sms'] }, 'Ade Events', 'en-US', 'UTC'),
    ).toEqual({
      line: 'Cancelled by Soirely at 20:40 on Mon, Nov 2, when messages from Ade Events were stopped. It will not go later.',
      more: 'The credits set aside for it are back in your balance.',
    });
    expect(
      caughtWholeLines(t, { ...at, channels: ['email'] }, 'Ade Events', 'en-US', 'UTC').more,
    ).toBeNull();
  });
});

describe('a delivery and a message the stop caught', () => {
  it('reads a caught text as Not sent: messages stopped, its not-sent mark and no reason', () => {
    const lines = reachLinesOf(
      t,
      [
        {
          guestId: 'g1',
          name: 'Ama Owusu',
          channel: 'sms',
          state: 'not_sent',
          reason: 'messages_stopped',
          code: null,
          at: null,
        },
      ],
      () => '',
      true,
      { locale: 'en' },
    );

    expect(lines[0]).toMatchObject({
      mark: 'notsent',
      word: 'SMS · Not sent: messages stopped',
      details: [],
    });
  });

  it('heads a message cancelled by the stop as Not sent · Messages stopped', () => {
    const line = headLine(
      t,
      {
        audience: 'all',
        conditions: null,
        state: 'cancelled',
        people: null,
        channels: ['email'],
        reason: 'messages_stopped',
      },
      'en-US',
    );

    expect(line.endsWith(' · Not sent · Messages stopped')).toBe(true);
  });
});
