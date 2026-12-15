import { afterEach, describe, expect, it, vi } from 'vitest';

import { enquiryEventRefusalOf, type EnquiryForEvent, eventFromEnquiry } from './enquiryEvent.ts';
import { visibleLength } from './visibleText.ts';

const OFFERED = ['NGN', 'GBP', 'EUR', 'USD'];
const word = (type: string) => ({ wedding: 'Wedding', anniversary: 'Anniversary' })[type] ?? type;

const BISI: EnquiryForEvent = {
  clientName: 'Bisi Adebayo',
  eventType: 'anniversary',
  date: '2027-02-14',
  where: 'Mayfair, London',
  budget: { currency: 'GBP' },
  proposedLead: { membershipId: 'm-tunde', name: 'Tunde Afolabi' },
};

/** 100 clusters: the bride with a skin tone, one cluster of seven code points, is the 60th. */
const LONG_CLIENT =
  'Oluwaseun Adebayo-Williams & Chiamaka Nwosu-Okonkwo, bride \u{1F470}\u{1F3FD}‍♀️ and groom, both families, Lagos & Enugu';

describe('eventFromEnquiry', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fills each field New event has from the enquiry, field for field', () => {
    expect(eventFromEnquiry(BISI, word, OFFERED, 'NGN')).toEqual({
      name: 'Bisi Adebayo · Anniversary',
      type: 'anniversary',
      date: '2027-02-14',
      venueName: 'Mayfair, London',
      host: 'Bisi Adebayo',
      currency: 'GBP',
      currencyFrom: 'budget',
      lead: { membershipId: 'm-tunde', name: 'Tunde Afolabi' },
    });
  });

  it('leaves empty what the enquiry left empty, and names the event after the client alone', () => {
    const sparse = {
      clientName: 'Chinedu Eze',
      eventType: null,
      date: null,
      where: null,
      budget: null,
      proposedLead: null,
    };

    expect(eventFromEnquiry(sparse, word, OFFERED, 'NGN')).toEqual({
      name: 'Chinedu Eze',
      type: null,
      date: '',
      venueName: '',
      host: 'Chinedu Eze',
      currency: 'NGN',
      currencyFrom: 'organisation',
      lead: null,
    });
  });

  it('keeps the organisation’s currency when the budget’s is not offered', () => {
    const kenji = { ...BISI, budget: { currency: 'JPY' } };

    expect(eventFromEnquiry(kenji, word, OFFERED, 'NGN')).toMatchObject({
      currency: 'NGN',
      currencyFrom: 'organisation',
    });
  });

  it('fills a date that has passed as it is', () => {
    expect(eventFromEnquiry({ ...BISI, date: '2020-01-04' }, word, OFFERED, 'NGN').date).toBe(
      '2020-01-04',
    );
  });

  it.each([
    ['with Intl.Segmenter', false],
    ['without it, as Hermes', true],
  ])('cuts an over-long name, venue and host to whole characters %s', (_, withoutSegmenter) => {
    if (withoutSegmenter) vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });

    const filled = eventFromEnquiry(
      {
        ...BISI,
        clientName: LONG_CLIENT,
        eventType: 'wedding',
        where: 'Fulham Palace, '.repeat(10),
      },
      word,
      OFFERED,
      'NGN',
    );

    expect(visibleLength(filled.name)).toBeLessThanOrEqual(120);
    expect(filled.name).toBe(`${LONG_CLIENT} · Wedding`.slice(0, filled.name.length));
    expect(filled.host).toBe(
      'Oluwaseun Adebayo-Williams & Chiamaka Nwosu-Okonkwo, bride \u{1F470}\u{1F3FD}‍♀️',
    );
    expect(filled.venueName).toBe('Fulham Palace, '.repeat(8).trimEnd());
    expect(filled.venueName.endsWith(' ')).toBe(false);
  });

  it('leaves out a cluster that would cross the limit rather than split it', () => {
    const host = eventFromEnquiry(
      { ...BISI, clientName: `${'a'.repeat(59)}\u{1F470}\u{1F3FD}‍♀️b` },
      word,
      OFFERED,
      'NGN',
    ).host;

    expect(host).toBe(`${'a'.repeat(59)}\u{1F470}\u{1F3FD}‍♀️`);
    expect(
      eventFromEnquiry(
        { ...BISI, clientName: `${'a'.repeat(60)}\u{1F470}\u{1F3FD}‍♀️` },
        word,
        OFFERED,
        'NGN',
      ).host,
    ).toBe('a'.repeat(60));
  });
});

describe('enquiryEventRefusalOf', () => {
  it('classifies a 409 enquiry_not_open as notOpen', () => {
    expect(enquiryEventRefusalOf({ status: 409, code: 'enquiry_not_open' })).toBe('notOpen');
  });

  it.each([
    [403, 'forbidden'],
    [404, 'not_found'],
  ])('classifies a %i %s as forbidden', (status, code) => {
    expect(enquiryEventRefusalOf({ status, code })).toBe('forbidden');
  });

  it('leaves other API errors unclassified', () => {
    expect(enquiryEventRefusalOf({ status: 422, code: 'validation_failed' })).toBeNull();
    expect(enquiryEventRefusalOf({ status: 503, code: 'service_unavailable' })).toBeNull();
    expect(enquiryEventRefusalOf({ status: 500, code: 'not_found' })).toBeNull();
  });
});
