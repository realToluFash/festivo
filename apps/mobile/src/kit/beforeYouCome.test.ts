import type { GuestMessageDelivery } from '@soirely/api-client';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import { beforeInsetOf, beforeLineOf, beforeLines } from './beforeYouCome.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const line = (
  channel: GuestMessageDelivery['channel'],
  state: GuestMessageDelivery['state'],
  reason: GuestMessageDelivery['reason'] = null,
  held: GuestMessageDelivery['held'] = null,
): GuestMessageDelivery => ({
  guestId: 'g_ada',
  name: 'Ada Obi',
  channel,
  state,
  reason,
  held,
  code: null,
  at: null,
});

describe('Before you come in Who it reached (sc-4329)', () => {
  it('reads a text held for credits as Held, with why under it, and the inset over the list', () => {
    const held = line('sms', 'queued', null, 'credits');

    expect(beforeLineOf(t, held)).toEqual({
      word: 'SMS · Held',
      under: 'No credits left. It goes once you add credits, if that is before the event starts.',
    });
    expect(beforeInsetOf(t, [line('email', 'delivered'), held])).toMatchObject({
      kind: 'held',
      word: 'Held',
    });
  });

  it('says the credits ran out only for a text dropped after waiting for them', () => {
    const ranOut = line('sms', 'not_sent', 'too_late', 'credits');

    expect(beforeLineOf(t, ranOut)).toEqual({
      word: 'SMS · Not sent: too late',
      under: 'No credits left when the event started. It was not charged.',
    });
    expect(beforeInsetOf(t, [ranOut])).toMatchObject({
      kind: 'tooLate',
      word: 'Not sent: too late',
    });
  });

  it('reads a text dropped after waiting for the morning or a pause as plain Not sent: too late', () => {
    const late = line('sms', 'not_sent', 'too_late');

    expect(beforeLineOf(t, late)).toEqual({ word: 'SMS · Not sent: too late', under: null });
    expect(beforeInsetOf(t, [line('email', 'delivered'), late])).toBeNull();
  });

  it('reads a guest it could only fail to email as Not reached, and a texted one by the texts alone', () => {
    const noEmail = line('email', 'not_sent', 'no_address');
    const texted = line('whatsapp', 'delivered');

    expect(beforeLineOf(t, noEmail)).toEqual({
      word: 'Not reached · No email address',
      under: null,
    });
    expect(beforeLines([noEmail])).toEqual([noEmail]);
    expect(beforeLines([noEmail, texted])).toEqual([texted]);
  });
});
