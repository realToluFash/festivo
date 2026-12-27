import type { ReplyReceipt } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { receiptLinesOf } from './receiptLines.ts';

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

const RECEIPTS: ReplyReceipt[] = [
  { id: 'r_2', state: 'bounced', reason: null, code: '5.1.1', at: '2026-11-03T09:36:00+00:00' },
  {
    id: 'r_1',
    state: 'not_sent',
    reason: 'unsubscribed',
    code: null,
    at: '2026-11-02T17:05:00+00:00',
  },
  { id: 'r_0', state: 'not_sent', reason: 'failed', code: null, at: '2026-11-01T08:00:00+00:00' },
];

describe('A guest’s reply receipt rows (sc-4328)', () => {
  it('gives one row per receipt in the order sent, newest first, each with its state and why', () => {
    const lines = receiptLinesOf(RECEIPTS, true, 'Africa/Lagos', 'en', i18n.t);

    expect(lines.map(({ id, line, why }) => [id, line, why])).toEqual([
      ['r_2', 'Bounced · Nov 3, 10:36', 'This address doesn’t exist (5.1.1)'],
      ['r_1', 'Not sent · Nov 2, 18:05', 'Unsubscribed'],
      ['r_0', 'Failed · Nov 1, 09:00', null],
    ]);
  });

  it('gives no row to a reader without guests.manage', () => {
    expect(receiptLinesOf(RECEIPTS, false, 'Africa/Lagos', 'en', i18n.t)).toEqual([]);
  });

  it('gives no row when the details carry no receipts', () => {
    expect(receiptLinesOf(undefined, true, 'Africa/Lagos', 'en', i18n.t)).toEqual([]);
  });
});
