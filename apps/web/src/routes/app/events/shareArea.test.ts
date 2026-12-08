import { type ShareLink, asShareLink } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  BLANK_SHARE,
  blankFor,
  linkLine,
  sentShare,
  serverProblems,
  shareProblems,
  shareUrl,
  titleInSentence,
  titleOf,
  zoneCity,
} from './shareArea.ts';

const t = i18next.getFixedT('en');
const TODAY = '2026-11-03';

function link(fields: Record<string, unknown> = {}): ShareLink {
  return asShareLink({
    id: 'l1',
    scope: 'payer',
    category: null,
    payer: { id: 'p1', name: 'Mr and Mrs Obi' },
    endsOn: null,
    passphrase: false,
    opens: 0,
    lastOpenedAt: null,
    createdBy: 'Ireti Adebayo',
    createdAt: '2026-11-01T10:00:00+00:00',
    revokedAt: null,
    live: true,
    ...fields,
  });
}

describe('Create a link’s checks (sc-94, decided 17 Oct)', () => {
  it('needs a category or a payer for those scopes', () => {
    expect(shareProblems(t, { ...BLANK_SHARE, scope: 'category' }, TODAY)).toEqual({
      category: 'Choose a category.',
    });
    expect(shareProblems(t, { ...BLANK_SHARE, scope: 'payer' }, TODAY)).toEqual({
      payerId: 'Choose a payer.',
    });
  });

  it('takes an end date only after today in the event’s time zone', () => {
    expect(shareProblems(t, { ...BLANK_SHARE, endsOn: TODAY }, TODAY).endsOn).toBe(
      'Choose a date after today.',
    );
    expect(shareProblems(t, { ...BLANK_SHARE, endsOn: '2026-11-04' }, TODAY)).toEqual({});
  });

  it('takes a passphrase of 8 to 64 characters, counted as characters, spaces and all', () => {
    const typed = (passphrase: string) =>
      shareProblems(t, { ...BLANK_SHARE, passphrase }, TODAY).passphrase;

    expect(typed('tunde26')).toBe(
      'Make the passphrase at least 8 characters long, or leave it empty.',
    );
    expect(typed('a b c de')).toBeUndefined();
    expect(typed('🎉'.repeat(64))).toBeUndefined();
    expect(typed('x'.repeat(65))).toBe('Shorten the passphrase to 64 characters or fewer.');
    expect(typed('')).toBeUndefined();
  });

  it('sends only what the scope uses, and empty as nothing', () => {
    expect(
      sentShare({ scope: 'whole', category: 'flowers', payerId: 'p1', endsOn: '', passphrase: '' }),
    ).toEqual({ scope: 'whole', category: null, payerId: null, endsOn: null, passphrase: null });
  });

  it('shows the server’s own words when it refuses a passphrase', () => {
    const tooLong = 'Shorten the passphrase to 64 characters or fewer.';

    expect(serverProblems(t, [{ propertyPath: 'passphrase', message: tooLong }]).passphrase).toBe(
      tooLong,
    );
  });

  it('opens on one payer’s share, the first payer chosen, while there is a payer', () => {
    expect(blankFor([{ id: 'p1' }, { id: 'p2' }])).toEqual({
      ...BLANK_SHARE,
      scope: 'payer',
      payerId: 'p1',
    });
    expect(blankFor([])).toEqual(BLANK_SHARE);
  });
});

describe('a link’s row (Budget-A-Share 1)', () => {
  it('says what it shows, its end, its passphrase, its opens and who made it', () => {
    expect(linkLine(t, link(), TODAY, 'Europe/London', 'en-GB')).toBe(
      'One payer’s share · No end date · Never opened · Made by Ireti Adebayo',
    );
    expect(
      linkLine(
        t,
        link({
          scope: 'whole',
          payer: null,
          endsOn: '2026-11-07',
          passphrase: true,
          opens: 3,
          lastOpenedAt: '2026-11-02T23:30:00+00:00',
        }),
        TODAY,
        'Europe/London',
        'en-GB',
      ),
    ).toBe(
      'Ends Sat 7 Nov · Asks for a passphrase · Opened 3 times, last on Mon 2 Nov · Made by Ireti Adebayo',
    );
  });

  it('says a past end date has ended', () => {
    expect(
      linkLine(
        t,
        link({ endsOn: '2026-10-31', opens: 1, lastOpenedAt: '2026-10-30T09:00:00Z' }),
        TODAY,
        'Europe/London',
        'en-GB',
      ),
    ).toBe(
      'One payer’s share · Ended Sat 31 Oct · Opened once, on Fri 30 Oct · Made by Ireti Adebayo',
    );
  });

  it('titles a link by what it shows', () => {
    expect(titleOf(t, link())).toBe('Mr and Mrs Obi’s share');
    expect(titleOf(t, link({ scope: 'category', category: 'flowers', payer: null }))).toBe(
      'Flowers',
    );
    expect(titleOf(t, link({ scope: 'whole', payer: null }))).toBe('The whole budget');
  });

  it('names a payer’s share in lower case inside the revoke question', () => {
    const fr = i18next.getFixedT('fr');

    expect(titleOf(fr, link())).toBe('Part de Mr and Mrs Obi');
    expect(titleInSentence(fr, link())).toBe('part de Mr and Mrs Obi');
    expect(titleInSentence(t, link({ scope: 'whole', payer: null }))).toBe('the whole budget');
  });
});

it('builds the link on this host, under /b/', () => {
  expect(shareUrl('Q7v4abcdefghijkmnopqrs', 'https://soirely.com')).toBe(
    'https://soirely.com/b/Q7v4abcdefghijkmnopqrs',
  );
});

it('names a time zone by its city', () => {
  expect(zoneCity('America/New_York')).toBe('New York');
});
