import { describe, expect, it } from 'vitest';

import { type Receipt, type ReceiptState, receiptLines } from './replyReceiptRows.ts';

const one = (state: ReceiptState): Receipt => ({ id: state, state, on: '2026-11-03', at: '09:36' });

describe('receiptLines (sc-4328)', () => {
  it('reads every state in Who it reached’s words, with its shape', () => {
    const states: ReceiptState[] = [
      'sending',
      'sent',
      'delivered',
      'read',
      'reportedSpam',
      'bounced',
      'failed',
      'notSent',
    ];
    expect(states.map((state) => receiptLines([one(state)])[0])).toEqual([
      { id: 'sending', mark: 'sending', line: 'Sending… · Nov 3, 09:36', why: null },
      { id: 'sent', mark: 'sent', line: 'Sent · Nov 3, 09:36', why: null },
      { id: 'delivered', mark: 'delivered', line: 'Delivered · Nov 3, 09:36', why: null },
      { id: 'read', mark: 'delivered', line: 'Read · Nov 3, 09:36', why: null },
      {
        id: 'reportedSpam',
        mark: 'delivered',
        line: 'Reported as spam · Nov 3, 09:36',
        why: null,
      },
      { id: 'bounced', mark: 'bounced', line: 'Bounced · Nov 3, 09:36', why: null },
      { id: 'failed', mark: 'bounced', line: 'Failed · Nov 3, 09:36', why: null },
      { id: 'notSent', mark: 'notsent', line: 'Not sent · Nov 3, 09:36', why: null },
    ]);
  });

  it('reads the three report states in French and Portuguese', () => {
    const lines = (lang: 'fr' | 'pt') =>
      (['sent', 'read', 'reportedSpam'] as const).map(
        (state) => receiptLines([one(state)], lang)[0]?.line,
      );
    expect(lines('fr')).toEqual([
      'Envoyé · 3 nov., 09:36',
      'Lu · 3 nov., 09:36',
      'Signalé comme spam · 3 nov., 09:36',
    ]);
    expect(lines('pt')).toEqual([
      'Enviado · 3 de nov., 09:36',
      'Lido · 3 de nov., 09:36',
      'Marcado como spam · 3 de nov., 09:36',
    ]);
  });
});
