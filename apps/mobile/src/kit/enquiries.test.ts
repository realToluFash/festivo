import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ApiError,
  ApiUnreachableError,
  type Enquiry,
  type SameClientMatch,
} from '@soirely/api-client';
import { enquiryProblems } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  apiRefusals,
  blankForm,
  changedWords,
  deleteRefusal,
  enquiriesUnlocked,
  enquiryEditOf,
  erasedTitle,
  firstRefused,
  formOf,
  ledByWords,
  markEnquiryDeleted,
  moneyWords,
  monthWords,
  newEnquiryInput,
  personWords,
  refusalWords,
  refusalsOf,
  sameClientAsked,
  sameClientWords,
  shortDay,
  takeEnquiryDeleted,
  whatLine,
  whatsAppUrl,
} from './enquiries.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key} ${JSON.stringify(values)}`) as unknown as TFunction;

const ORG = { countryCode: 'GB', currency: 'GBP' };
const NOW = new Date('2026-12-08T10:00:00Z');

/** As `EnquirySerialiser::enquiry` answers it. */
const ENQUIRY: Enquiry = {
  id: 'e1',
  status: 'open',
  clientName: 'Ada Okafor',
  eventType: 'wedding',
  date: '2027-06-12',
  month: null,
  assignedTo: { membershipId: 'm1', name: 'Folake Adeyemi', you: true },
  changedAt: '2026-12-08T08:15:00+00:00',
  erasedAt: null,
  erasesOn: null,
  phone: { number: '+447400123456', countryCode: 'GB' },
  email: 'ada@example.com',
  bestWay: 'whatsapp',
  guests: 120,
  where: 'Hampton Manor',
  budget: { amount: '30000', currency: 'GBP' },
  foundVia: 'instagram',
  lost: null,
  createdAt: '2026-12-08T08:15:00+00:00',
  closedAt: null,
  notes: [],
  may: {
    edit: true,
    assign: true,
    delete: true,
    book: true,
    chooseLeader: true,
    createEvent: true,
  },
  consultations: [],
  readsAsLeader: false,
  event: null,
  eventDeleted: false,
  proposedLead: null,
  nextConsultation: null,
};

describe('the way in', () => {
  it('shows only where the plan lists enquiries', () => {
    expect(enquiriesUnlocked({ features: ['audit_log', 'enquiries'] })).toBe(true);
    expect(enquiriesUnlocked({ features: [] })).toBe(false);
    expect(enquiriesUnlocked(null)).toBe(false);
  });

  it('reads Enquiries in each language with l10n’s nouns', () => {
    const words = ['en', 'es', 'fr', 'pt'].map(
      (locale) =>
        (
          JSON.parse(
            readFileSync(
              join(import.meta.dirname, '..', 'i18n', 'locales', `${locale}.json`),
              'utf8',
            ),
          ) as { enquiries: { wayIn: string } }
        ).enquiries.wayIn,
    );

    expect(words).toEqual(['Enquiries', 'Consultas', 'Demandes', 'Pedidos']);
  });
});

describe('a row', () => {
  it('says the type and the day, the year only when it is not this one', () => {
    const typeWord = (type: string) => type.toUpperCase();

    expect(whatLine(ENQUIRY, typeWord, 'No date yet', NOW, 'en-GB')).toBe(
      'WEDDING · Saturday, 12 Jun 2027',
    );
    expect(whatLine({ eventType: null, date: null }, typeWord, 'No date yet', NOW, 'en-GB')).toBe(
      'No date yet',
    );
  });

  it('says when it last changed as a relative time', () => {
    expect(changedWords('2026-12-08T08:00:00Z', NOW, 'en')).toBe('2 hours ago');
    expect(changedWords('2026-12-07T09:00:00Z', NOW, 'en')).toBe('Yesterday');
  });

  it('says Not assigned for nobody, and marks the viewer only where asked', () => {
    expect(personWords(null, t, true)).toBe('enquiries.notAssigned');
    expect(personWords(ENQUIRY.assignedTo, t, false)).toBe('Folake Adeyemi');
    expect(personWords(ENQUIRY.assignedTo, t, true)).toContain('enquiries.you');
  });

  it("names a consultation's leader without marking the reader (sc-31228)", () => {
    expect(ledByWords(null, t)).toBeNull();
    expect(ledByWords({ membershipId: 'm9', name: 'Folake Adeyemi', you: true }, t)).toBe(
      'enquiries.consultations.ledBy {"name":"Folake Adeyemi"}',
    );
  });
});

describe('the form', () => {
  it('sends the phone with its country, blanks as nothing, and the first note', () => {
    const form = {
      ...blankForm(ORG, 'm1'),
      clientName: ' Ama Mensah ',
      phone: '07700 900456',
      mind: '  ',
      guests: '1,200',
      amount: '120.50',
    };

    expect(newEnquiryInput(form, true)).toEqual({
      clientName: 'Ama Mensah',
      phoneNumber: '07700 900456',
      phoneCountryCode: 'GB',
      email: null,
      bestWay: null,
      eventType: null,
      date: null,
      guests: 1200,
      where: null,
      budgetAmount: '120.50',
      budgetCurrency: 'GBP',
      foundVia: null,
      note: null,
      assignedTo: 'm1',
    });
    expect(newEnquiryInput(form, false).assignedTo).toBeNull();
  });

  it('opens an edit on the enquiry as it is, and sends only what changed', () => {
    const was = formOf(ENQUIRY, ORG);

    expect(was.phone).toBe('07400 123456');
    expect(was.country).toBe('GB');
    expect(enquiryEditOf(was, was)).toEqual({});
    expect(enquiryEditOf({ ...was, guests: '80' }, was)).toEqual({ guests: 80 });
    expect(enquiryEditOf({ ...was, currency: 'EUR' }, was)).toEqual({
      budgetAmount: '30000',
      budgetCurrency: 'EUR',
    });
  });

  it('words each refusal and focuses the first', () => {
    const problems = enquiryProblems({ ...blankForm(ORG, null), guests: '0' }, '2026-12-08');
    const refusals = refusalsOf(problems, (problem) =>
      refusalWords(problem, t, 'GB', () => 'United Kingdom', 'GBP'),
    );

    expect(refusals).toEqual({
      clientName: 'enquiries.refusal.nameBlank',
      phone: 'enquiries.refusal.contactMissing',
      guests: 'enquiries.refusal.guests {"most":100000}',
    });
    expect(firstRefused(refusals)).toBe('clientName');
  });

  it('lands each of the API’s violations on its field, in its own words', () => {
    const error = new ApiError({
      type: 'https://soirely.com/errors/validation_failed',
      title: 'Validation failed',
      status: 422,
      violations: [
        { propertyPath: 'phoneNumber', message: 'That is not a phone number.', code: 'x' },
        { propertyPath: 'budgetAmount', message: 'Enter an amount above 0.', code: 'y' },
      ],
    });

    expect(apiRefusals(error)).toEqual({
      phone: 'That is not a phone number.',
      amount: 'Enter an amount above 0.',
    });
    expect(apiRefusals(new Error('offline'))).toBeNull();
  });
});

describe('the same client', () => {
  it('asks only for a phone the checks pass, or an email typed', () => {
    const form = { phone: '07700 900456', country: 'GB', email: ' ' };

    expect(sameClientAsked(form, 'phone')).toEqual({
      phoneNumber: '+447700900456',
      phoneCountryCode: 'GB',
      email: null,
    });
    expect(sameClientAsked({ ...form, phone: '0770' }, 'phone')).toBeNull();
    expect(sameClientAsked(form, 'email')).toBeNull();
  });

  it('names the enquiry only to someone who may see it', () => {
    const seen: SameClientMatch = {
      by: 'phone',
      enquiry: { id: 'e1', clientName: 'Ada', assignedTo: 'Kemi' },
    };

    expect(sameClientWords(seen, t)).toContain('enquiries.form.sameSeenPhone');
    expect(
      sameClientWords({ by: 'email', enquiry: { ...seen.enquiry!, assignedTo: null } }, t),
    ).toContain('enquiries.form.sameSeenEmailNotAssigned');
    expect(sameClientWords({ by: 'phone', enquiry: null }, t)).toBe(
      'enquiries.form.sameHiddenPhone',
    );
    expect(sameClientWords(null, t)).toBeNull();
  });
});

describe('the page', () => {
  it('writes money in its own currency, and links WhatsApp to the number', () => {
    expect(moneyWords({ amount: '30000', currency: 'GBP' }, 'en-GB')).toBe('£30,000');
    expect(moneyWords({ amount: '120.5', currency: 'GBP' }, 'en-GB')).toBe('£120.50');
    expect(moneyWords({ amount: '25000.00', currency: 'GBP' }, 'en-GB')).toBe('£25,000');
    expect(whatsAppUrl('+447400123456')).toBe('https://wa.me/447400123456');
  });
});

describe('an erased enquiry', () => {
  const typeWord = (type: string) => (type === 'wedding' ? 'Wedding' : type);
  const title = (eventType: string | null, month: string | null) =>
    erasedTitle({ eventType, month }, 'Erased enquiry', typeWord, 'en-US');

  it('is titled by its type and month', () => {
    expect(title('wedding', '2027-06')).toBe('Erased enquiry · Wedding · June 2027');
  });

  it('leaves out a part it never had, with its separator, and never says No date yet', () => {
    expect(title(null, '2027-06')).toBe('Erased enquiry · June 2027');
    expect(title('wedding', null)).toBe('Erased enquiry · Wedding');
    expect(title(null, null)).toBe('Erased enquiry');
  });

  it.each([
    ['es', 'junio de 2027'],
    ['fr', 'juin 2027'],
    ['pt', 'junho de 2027'],
  ])('reads the month in %s', (locale, said) => {
    expect(monthWords('2027-06', locale)).toBe(said);
  });

  it('dates a day as it is, and a timestamp as its day where the reader is', () => {
    expect(shortDay('2026-12-04', 'en-US')).toBe('Dec 4, 2026');
    expect(shortDay(new Date(2026, 11, 9, 23, 30).toISOString(), 'en-US')).toBe('Dec 9, 2026');
    expect(shortDay(new Date(2026, 11, 10, 0, 30).toISOString(), 'en-US')).toBe('Dec 10, 2026');
  });
});

describe('Delete enquiry', () => {
  const problem = (type: string, status: number) =>
    new ApiError({ type: `https://soirely.com/errors/${type}`, title: 'No.', status });

  it('is told Won since the confirm opened by the 409', () => {
    expect(deleteRefusal(problem('enquiry_has_event', 409))).toBe('race');
  });

  it('is offline when the API cannot be reached', () => {
    expect(deleteRefusal(new ApiUnreachableError())).toBe('offline');
  });

  it('changed nothing on anything else', () => {
    expect(deleteRefusal(problem('forbidden', 403))).toBe('failed');
    expect(deleteRefusal(new Error('boom'))).toBe('failed');
  });

  it('tells the list it lands on once', () => {
    expect(takeEnquiryDeleted()).toBe(false);
    markEnquiryDeleted();
    expect(takeEnquiryDeleted()).toBe(true);
    expect(takeEnquiryDeleted()).toBe(false);
  });
});
