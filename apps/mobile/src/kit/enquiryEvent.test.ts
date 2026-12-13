import {
  ApiError,
  type Enquiry,
  type EnquiryPerson,
  type NewEvent,
  type OrganisationEvent,
} from '@soirely/api-client';
import { describe, expect, it, vi } from 'vitest';

import {
  createFrom,
  createRefusalOf,
  enquiryEventParts,
  filledFromEnquiry,
  fromEnquiryRow,
  leadChosen,
  leadRemoved,
  staleChangeKey,
} from './enquiryEvent.ts';
import { blankEvent, newEventOf } from './eventForm.ts';

const ORG = { timezone: 'Africa/Lagos', currency: 'NGN' };
const typeWord = (type: string) =>
  ({ anniversary: 'Anniversary', wedding: 'Wedding' })[type] ?? type;
const TUNDE: EnquiryPerson = { membershipId: 'm-tunde', name: 'Tunde Afolabi', you: false };
const CHIDI: EnquiryPerson = { membershipId: 'm-chidi', name: 'Chidi Nnamdi', you: false };

/** As `EnquirySerialiser::enquiryPage` answers it to an Owner on an Open enquiry. */
const BISI: Enquiry = {
  id: 'enq-bisi',
  status: 'open',
  clientName: 'Bisi Adebayo',
  eventType: 'anniversary',
  date: '2027-02-14',
  month: null,
  assignedTo: TUNDE,
  changedAt: '2026-12-08T08:15:00+00:00',
  erasedAt: null,
  erasesOn: null,
  phone: null,
  email: 'bisi@example.com',
  bestWay: null,
  guests: 150,
  where: 'Victoria Island, Lagos',
  budget: { amount: '30000', currency: 'GBP' },
  foundVia: null,
  lost: null,
  createdAt: '2026-12-08T08:15:00+00:00',
  closedAt: null,
  notes: [],
  consultations: [],
  readsAsLeader: false,
  nextConsultation: null,
  event: null,
  eventDeleted: false,
  proposedLead: TUNDE,
  may: {
    edit: true,
    assign: true,
    delete: true,
    book: true,
    chooseLeader: true,
    createEvent: true,
  },
};

const MADE = { id: 'ev-1', name: 'Bisi Adebayo · Anniversary' } as OrganisationEvent;

function fakeApi() {
  return {
    createEvent: vi.fn((_org: string, _body: NewEvent) => Promise.resolve(MADE)),
    createEventFromEnquiry: vi.fn(
      (_org: string, _enquiry: string, _body: NewEvent, _lead: string | null) =>
        Promise.resolve({ event: MADE, enquiry: { ...BISI, status: 'won' as const } }),
    ),
  };
}

const problem = (type: string, status: number) =>
  new ApiError({ type: `https://soirely.com/errors/${type}`, title: 'No.', status });

describe('New event filled from an enquiry (sc-31232)', () => {
  it('fills name, type, both dates with empty times, venue, one host and the budget’s currency', () => {
    const filled = filledFromEnquiry(ORG, BISI, typeWord);

    expect(filled.client).toBe('Bisi Adebayo');
    expect(filled.typed).toEqual({
      ...blankEvent(ORG),
      draft: {
        name: 'Bisi Adebayo · Anniversary',
        type: 'anniversary',
        startDate: '2027-02-14',
        startTime: '',
        endDate: '2027-02-14',
        endTime: '',
      },
      venue: { ...blankEvent(ORG).venue, name: 'Victoria Island, Lagos' },
      currency: 'GBP',
      hosts: [{ key: 0, name: 'Bisi Adebayo' }],
    });
    expect(filled.typed.timeZone).toBe('Africa/Lagos');
    expect(filled.currencyFrom).toBe('budget');
  });

  it('keeps the organisation’s zone and currency, and names the event after the client alone, from a sparse enquiry', () => {
    const filled = filledFromEnquiry(
      ORG,
      { ...BISI, eventType: null, date: null, where: null, budget: null, proposedLead: null },
      typeWord,
    );

    expect(filled.typed.draft).toEqual({
      name: 'Bisi Adebayo',
      type: '',
      startDate: '',
      startTime: '',
      endDate: '',
      endTime: '',
    });
    expect(filled.typed.venue.name).toBe('');
    expect(filled.typed.currency).toBe('NGN');
    expect(filled.currencyFrom).toBe('organisation');
  });

  it('proposes the assigned Member as Lead, and has no Lead part without one', () => {
    expect(filledFromEnquiry(ORG, BISI, typeWord).lead).toEqual({
      chosen: { membershipId: 'm-tunde', name: 'Tunde Afolabi' },
      was: 'Tunde Afolabi',
    });
    expect(filledFromEnquiry(ORG, { ...BISI, proposedLead: null }, typeWord).lead).toBeNull();
  });
});

describe('Create event from the enquiry', () => {
  const filled = filledFromEnquiry(ORG, BISI, typeWord);
  const body = newEventOf({
    ...filled.typed,
    draft: { ...filled.typed.draft, startTime: '14:00', endTime: '22:00' },
  });
  if (body == null) throw new Error('A filled typed event has a type.');

  it('sends the proposed Lead as it opened', async () => {
    const client = fakeApi();
    await createFrom(client, 'org-1', body, { enquiryId: BISI.id, lead: filled.lead });

    expect(client.createEventFromEnquiry).toHaveBeenCalledWith(
      'org-1',
      'enq-bisi',
      body,
      'm-tunde',
      null,
    );
    expect(client.createEvent).not.toHaveBeenCalled();
  });

  it('sends null once the Lead is removed', async () => {
    const client = fakeApi();
    const lead = filled.lead == null ? null : leadRemoved(filled.lead);
    await createFrom(client, 'org-1', body, { enquiryId: BISI.id, lead });

    expect(lead).toEqual({ chosen: null, was: 'Tunde Afolabi' });
    expect(client.createEventFromEnquiry).toHaveBeenCalledWith(
      'org-1',
      'enq-bisi',
      body,
      null,
      null,
    );
  });

  it('sends the new Member once the Lead is changed', async () => {
    const client = fakeApi();
    const made = await createFrom(client, 'org-1', body, {
      enquiryId: BISI.id,
      lead: leadChosen(CHIDI),
    });

    expect(client.createEventFromEnquiry).toHaveBeenCalledWith(
      'org-1',
      'enq-bisi',
      body,
      'm-chidi',
      null,
    );
    expect(made).toBe(MADE);
  });

  it("names the assistant's draft when a saved field holds its proposal (sc-31233)", async () => {
    const client = fakeApi();
    await createFrom(client, 'org-1', body, {
      enquiryId: BISI.id,
      lead: filled.lead,
      callId: 'call-1',
    });

    expect(client.createEventFromEnquiry).toHaveBeenCalledWith(
      'org-1',
      'enq-bisi',
      body,
      'm-tunde',
      'call-1',
    );
  });

  it('closes over the enquiry on 409 enquiry_not_open, and keeps the form on a 403', () => {
    expect(createRefusalOf(problem('enquiry_not_open', 409))).toBe('notOpen');
    expect(createRefusalOf(problem('forbidden', 403))).toBe('forbidden');
    expect(createRefusalOf(problem('validation_failed', 422))).toBeNull();
    expect(createRefusalOf(new Error('offline'))).toBeNull();
  });
});

describe('New event from Events is as it was (regression)', () => {
  it('opens blank and creates with New event’s own call, never the enquiry’s', async () => {
    const client = fakeApi();
    const body = newEventOf({
      ...blankEvent(ORG),
      draft: {
        name: 'Gala',
        type: 'corporate',
        startDate: '2027-01-01',
        startTime: '18:00',
        endDate: '2027-01-01',
        endTime: '23:00',
      },
      hosts: [{ key: 0, name: 'Ada' }],
    });
    if (body == null) throw new Error('A typed event has a type.');

    await createFrom(client, 'org-1', body, null);

    expect(client.createEvent).toHaveBeenCalledWith('org-1', body);
    expect(client.createEventFromEnquiry).not.toHaveBeenCalled();
  });
});

describe('the enquiry’s page', () => {
  it('offers Create event where it may, and the Member’s line in its place on an Open one', () => {
    expect(enquiryEventParts(BISI)).toMatchObject({ creates: true, memberLine: false });

    const member = { ...BISI, proposedLead: null, may: { ...BISI.may, createEvent: false } };
    expect(enquiryEventParts(member)).toMatchObject({ creates: false, memberLine: true });
    expect(enquiryEventParts({ ...member, status: 'lost' })).toMatchObject({
      creates: false,
      memberLine: false,
    });
  });

  it('links a Won enquiry to the event it became', () => {
    const event = { id: 'ev-1', name: 'Bisi Adebayo · Anniversary' };
    const won = {
      ...BISI,
      status: 'won' as const,
      event,
      proposedLead: null,
      may: { ...BISI.may, createEvent: false, delete: false },
    };

    expect(enquiryEventParts(won)).toEqual({
      creates: false,
      memberLine: false,
      became: event,
      eventDeleted: false,
    });
  });

  it('says the event made from it was deleted on an Open one', () => {
    expect(enquiryEventParts({ ...BISI, eventDeleted: true }).eventDeleted).toBe(true);
    expect(enquiryEventParts(BISI).eventDeleted).toBe(false);
  });

  it('says why a stale Reopen or Close as lost changed nothing', () => {
    const hasEvent = problem('enquiry_has_event', 409);

    expect(staleChangeKey(hasEvent, 'reopen')).toBe('enquiries.event.notReopened');
    expect(staleChangeKey(hasEvent, 'close')).toBe('enquiries.event.notClosed');
    expect(staleChangeKey(problem('validation_failed', 422), 'close')).toBeNull();
  });
});

describe('the event’s Overview', () => {
  it('ends Details with the enquiry it was made from', () => {
    expect(fromEnquiryRow({ id: 'enq-bisi', clientName: 'Bisi Adebayo' })).toEqual({
      client: 'Bisi Adebayo',
      href: '/enquiries/enq-bisi',
    });
  });

  it('shows nothing for an event made any other way', () => {
    expect(fromEnquiryRow(null)).toBeNull();
  });
});
