import { describe, expect, it } from 'vitest';

import { plainOf, receiptOf, shownOf } from './replyReceipt.ts';
import { receiptLines } from './replyReceiptRows.ts';

describe('the reply receipt’s email (sc-4328)', () => {
  it('takes one whole-sentence subject per answer, the same when a host recorded it', () => {
    expect(shownOf(receiptOf('coming')).subject).toBe('Adaeze and Tobi’s wedding: you’re coming');
    expect(shownOf(receiptOf('notComing')).subject).toBe(
      'Adaeze and Tobi’s wedding: you’re not coming',
    );
    expect(shownOf(receiptOf('notSure')).subject).toBe(
      'Adaeze and Tobi’s wedding: you’re not sure yet',
    );
    expect(shownOf(receiptOf('recorded')).subject).toBe('Adaeze and Tobi’s wedding: you’re coming');
  });

  it('says who recorded it only when a host made the last change', () => {
    expect(shownOf(receiptOf('recorded')).recorded).toBe('Adaeze and Tobi recorded your answer.');
    expect(shownOf(receiptOf('coming')).recorded).toBeNull();
  });

  it('gives each companion their state, and a place with no name as Not named yet', () => {
    expect(shownOf(receiptOf('companions')).with?.lines).toEqual([
      'Esi Mensah · Coming',
      'Kofi Mensah · Not coming',
      'Not named yet',
    ]);
    expect(shownOf(receiptOf('coming')).with).toBeNull();
  });

  it('says dietary needs were given and never names one, nor counts them', () => {
    expect(shownOf(receiptOf('needs')).needs).toBe('You told us about dietary needs.');
    const blocks = plainOf(receiptOf('needs')).split('\n\n');
    expect(blocks.filter((block) => /dietary|need/iu.test(block))).toEqual([
      'You told us about dietary needs.',
    ]);
  });

  it('leaves out Where with no venue, and the needs and companions with none given', () => {
    const sparse = shownOf(receiptOf('sparse'));
    expect(sparse.where).toBeNull();
    expect(sparse.needs).toBeNull();
    expect(sparse.with).toBeNull();
    expect(plainOf(receiptOf('sparse'))).not.toContain('Where');
  });

  it('carries the household’s words into the plain-text part (sc-171532)', () => {
    const blocks = plainOf(receiptOf('household')).split('\n\n');
    expect(blocks[2]).toBe('Your household is coming. You are not.');
    expect(blocks[3]).toBe(
      [
        'Who’s coming',
        'Kwame Mensah · Not coming',
        'Esi Mensah · Coming',
        'Kofi Mensah · Not coming',
        'Not named yet',
      ].join('\n'),
    );
    expect(plainOf(receiptOf('household'))).not.toContain('You are coming.');
  });

  it('writes the plain-text part with the page and Stop emails links spelled out', () => {
    expect(plainOf(receiptOf('coming'))).toBe(
      [
        'Dear Kwame,',
        'Here is the answer we have for you to Adaeze and Tobi’s wedding.',
        'You are coming.',
        'When\nSaturday, Dec 19 at 16:00',
        'Where\nThe Landmark\n222 Marylebone Road, London NW1 6JQ',
        'Change my answer: https://soirely.com/g/k3Vq9TzX2mLp8RwY4nB7cA',
        'Your page always shows the latest details. This link is yours alone, so please do not forward this email.',
        'Ire Events sent this through Soirely because you are on the guest list for Adaeze and Tobi’s wedding.\nStop emails from Ire Events: https://soirely.com/stop/Vb3nQ8rT1yKw6LpZ',
      ].join('\n\n'),
    );
  });
});

describe('the hosts’ Reply received rows (sc-4328)', () => {
  it('puts the newest first, each with its state, day and 24-hour time', () => {
    const lines = receiptLines([
      { id: 'a', state: 'delivered', on: '2026-10-02', at: '18:27' },
      { id: 'b', state: 'bounced', on: '2026-11-03', at: '09:36', why: 'doesntExist' },
    ]);
    expect(lines.map((one) => [one.line, one.why, one.mark])).toEqual([
      ['Bounced · Nov 3, 09:36', 'This address doesn’t exist (5.1.1)', 'bounced'],
      ['Delivered · Oct 2, 18:27', null, 'delivered'],
    ]);
  });

  it('gives Not sent its reason and Failed Bounced’s shape with no reason', () => {
    const [notSent, failed] = receiptLines([
      { id: 'a', state: 'notSent', on: '2026-11-03', at: '09:36', why: 'unsubscribed' },
      { id: 'b', state: 'failed', on: '2026-11-02', at: '09:36', why: 'doesntExist' },
    ]);
    expect(notSent).toMatchObject({ line: 'Not sent · Nov 3, 09:36', why: 'Unsubscribed' });
    expect(notSent?.mark).toBe('notsent');
    expect(failed).toMatchObject({ line: 'Failed · Nov 2, 09:36', why: null, mark: 'bounced' });
  });

  it('speaks French and Portuguese at their length', () => {
    const receipt = [
      { id: 'a', state: 'notSent', on: '2026-11-03', at: '09:36', why: 'addressBouncing' },
    ] as const;
    expect(receiptLines(receipt, 'fr')[0]).toMatchObject({
      line: 'Non envoyé · 3 nov., 09:36',
      why: 'L’adresse rejette les e-mails',
    });
    expect(receiptLines(receipt, 'pt')[0]).toMatchObject({
      line: 'Não enviado · 3 de nov., 09:36',
      why: 'O endereço está a devolver os e-mails',
    });
  });
});
