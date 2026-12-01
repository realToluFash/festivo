import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { type Translate } from './eventWords.ts';
import {
  billingBannerOf,
  readOnlyRefusalOf,
  readOnlyWayPastOf,
  runsNormally,
} from './readOnlyRefusal.ts';

const t = ((key: string, values?: Record<string, string | number>) =>
  values == null ? key : `${key} ${JSON.stringify(values)}`) as Translate;

const READ_ONLY = new ApiError({
  type: 'https://soirely.com/errors/billing_read_only',
  title: 'The organisation is read-only until the payment is made.',
  status: 403,
});

const ORGANISATION = { name: 'Ìrè Events', timezone: 'Africa/Lagos' };

describe('readOnlyRefusalOf (sc-3937)', () => {
  it('reads anything but billing_read_only as no refusal', () => {
    expect(readOnlyRefusalOf(new Error('offline'), 'makeLive', t, 'Ìrè Events')).toBeNull();
    expect(
      readOnlyRefusalOf(
        new ApiError({
          type: 'https://soirely.com/errors/plan_limit_reached',
          title: 'No.',
          status: 403,
        }),
        'makeLive',
        t,
        'Ìrè Events',
      ),
    ).toBeNull();
  });

  it('keeps each piece of work with its own safe line and way back', () => {
    expect(readOnlyRefusalOf(READ_ONLY, 'makeLive', t, 'Ìrè Events')).toEqual({
      title: 'readOnly.title {"organisation":"Ìrè Events"}',
      safe: 'readOnly.safe.draft',
      back: 'readOnly.back.draft',
    });
    expect(readOnlyRefusalOf(READ_ONLY, 'createEvent', t, 'x')?.back).toBe('readOnly.back.form');
    expect(readOnlyRefusalOf(READ_ONLY, 'guestNotLive', t, 'x')?.safe).toBe('readOnly.safe.form');
    expect(readOnlyRefusalOf(READ_ONLY, 'import', t, 'x')).toMatchObject({
      safe: 'readOnly.safe.import',
      back: 'readOnly.back.import',
    });
    expect(readOnlyRefusalOf(READ_ONLY, 'invite', t, 'x')).toMatchObject({
      safe: 'readOnly.safe.form',
      back: 'readOnly.back.invitation',
    });
    expect(readOnlyRefusalOf(READ_ONLY, 'message', t, 'x')).toMatchObject({
      safe: 'readOnly.safe.message',
      back: 'readOnly.back.message',
    });
  });

  it('pays on the web for billing.manage, says so plainly in the app, and asks otherwise', () => {
    expect(readOnlyWayPastOf(true, 'web')).toBe('pay');
    expect(readOnlyWayPastOf(true, 'app')).toBe('inApp');
    expect(readOnlyWayPastOf(false, 'web')).toBe('ask');
    expect(readOnlyWayPastOf(false, 'app')).toBe('ask');
  });
});

describe('billingBannerOf (sc-3937)', () => {
  const pastDue = {
    status: 'past_due',
    retryAt: '2026-11-30T09:00:00+00:00',
    readOnlyAt: '2026-12-10T09:00:00+00:00',
  };

  it('says the next try and the read-only day in the house form, with the button for billing.manage', () => {
    expect(
      billingBannerOf(pastDue, ORGANISATION, { read: true, manage: true }, t, 'en-US'),
    ).toEqual({
      words:
        'readOnly.pastDue.failed readOnly.pastDue.retry {"retryDate":"Monday, Nov 30"} readOnly.pastDue.readOnlyFrom {"readOnlyDate":"Thursday, Dec 10","organisation":"Ìrè Events"}',
      update: true,
    });
  });

  it('leaves the middle sentence out when the provider gives no next try', () => {
    expect(
      billingBannerOf(
        { ...pastDue, retryAt: null },
        ORGANISATION,
        { read: true, manage: false },
        t,
        'en-US',
      ),
    ).toEqual({
      words:
        'readOnly.pastDue.failed readOnly.pastDue.readOnlyFrom {"readOnlyDate":"Thursday, Dec 10","organisation":"Ìrè Events"}',
      update: false,
    });
  });

  it('shows read-only to billing.read, and nothing to anyone else or once paid', () => {
    const readOnly = { status: 'read_only', retryAt: null, readOnlyAt: null };

    expect(
      billingBannerOf(readOnly, ORGANISATION, { read: true, manage: true }, t, 'en-US'),
    ).toEqual({
      words: 'readOnly.banner',
      update: true,
    });
    expect(
      billingBannerOf(readOnly, ORGANISATION, { read: false, manage: false }, t, 'en-US'),
    ).toBeNull();
    expect(
      billingBannerOf(
        { ...readOnly, status: 'active' },
        ORGANISATION,
        { read: true, manage: true },
        t,
        'en-US',
      ),
    ).toBeNull();
  });

  it('runs normally only beside a live event while read-only', () => {
    expect(runsNormally('read_only', 'live')).toBe(true);
    expect(runsNormally('read_only', 'draft')).toBe(false);
    expect(runsNormally('read_only', 'paused')).toBe(false);
    expect(runsNormally('past_due', 'live')).toBe(false);
  });
});
