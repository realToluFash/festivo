import type { Enquiry, SameClientMatch } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { membership } from '../../../test-memberships.ts';
import { blankTyped, fieldsOf, sameClientWords, typedOf } from './enquiryForm.ts';

const ORG = membership({ countryCode: 'GB', currency: 'GBP' });

const t = ((key: string, values?: Record<string, string>) =>
  `${key}${values == null ? '' : ` ${JSON.stringify(values)}`}`) as never;

describe('New enquiry’s form (sc-31226)', () => {
  it('starts in the organisation’s country and currency', () => {
    const blank = blankTyped(ORG, null);

    expect(blank.country).toBe('GB');
    expect(blank.currency).toBe('GBP');
  });

  it('sends a name and a phone alone, every blank as null', () => {
    const sent = fieldsOf({ ...blankTyped(ORG, null), clientName: ' Ama ', phone: '07700 900456' });

    expect(sent).toEqual({
      clientName: 'Ama',
      phoneNumber: '+447700900456',
      phoneCountryCode: 'GB',
      email: null,
      bestWay: null,
      eventType: null,
      date: null,
      guests: null,
      where: null,
      budgetAmount: null,
      budgetCurrency: null,
      foundVia: null,
    });
  });

  it('sends the budget in major units with its currency, and guests as a number', () => {
    const sent = fieldsOf({
      ...blankTyped(ORG, null),
      clientName: 'Ama',
      email: 'ama@example.com',
      amount: '30,000',
      guests: '1,200',
    });

    expect(sent.budgetAmount).toBe('30000');
    expect(sent.budgetCurrency).toBe('GBP');
    expect(sent.guests).toBe(1200);
  });

  it('fills Edit from the enquiry as the API answers it', () => {
    const enquiry: Enquiry = {
      id: 'e1',
      status: 'open',
      clientName: 'Ada Okafor',
      eventType: 'wedding',
      date: '2027-06-12',
      month: null,
      assignedTo: { membershipId: 'm1', name: 'Folake Adeyemi', you: true },
      changedAt: '2026-11-18T08:15:00+00:00',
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
      createdAt: '2026-11-18T08:15:00+00:00',
      closedAt: null,
      notes: [],
      may: {
        edit: true,
        assign: true,
        delete: true,
        book: true,
        chooseLeader: true,
        createEvent: false,
      },
      event: null,
      eventDeleted: false,
      proposedLead: null,
      consultations: [],
      readsAsLeader: false,
      nextConsultation: null,
    };
    const typed = typedOf(enquiry, ORG);

    expect(typed.country).toBe('GB');
    expect(typed.phone).not.toBe('');
    expect(typed.guests).toBe('120');
    expect(typed.assignedTo).toBe('m1');
    expect(fieldsOf(typed).phoneNumber).toBe('+447400123456');
  });
});

describe('the same client', () => {
  it('names the client and who has it, with a link, to someone who may see it', () => {
    const match: SameClientMatch = {
      by: 'phone',
      enquiry: { id: 'e1', clientName: 'Ada Okafor', assignedTo: 'Kemi Ojo' },
    };

    expect(sameClientWords(match, t)).toEqual({
      line: 'enquiries.form.duplicatePhone {"client":"Ada Okafor","person":"Kemi Ojo"}',
      to: '/app/enquiries/e1',
    });
  });

  it('says an unassigned one is not assigned, and words an email match as an email', () => {
    const match: SameClientMatch = {
      by: 'email',
      enquiry: { id: 'e1', clientName: 'Ada Okafor', assignedTo: null },
    };

    expect(sameClientWords(match, t).line).toBe(
      'enquiries.form.duplicateEmailNobody {"client":"Ada Okafor"}',
    );
  });

  it('names nobody to a Member who may not see it', () => {
    expect(sameClientWords({ by: 'phone', enquiry: null }, t)).toEqual({
      line: 'enquiries.form.duplicatePhoneHidden',
      to: null,
    });
  });
});
