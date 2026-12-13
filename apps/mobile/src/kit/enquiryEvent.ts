import {
  ApiError,
  type ApiClient,
  type Enquiry,
  type EnquiryPerson,
  type EventEnquiry,
  type NewEvent,
  type OrganisationEvent,
} from '@soirely/api-client';
import {
  CURRENCY_CODES,
  type CurrencyFrom,
  type EventType,
  eventFromEnquiry,
  isEventType,
  venueDraftOf,
} from '@soirely/domain';

import { enquiryHref } from './enquiries.ts';
import { type EventTyped, blankEvent } from './eventForm.ts';

export interface ProposedLead {
  membershipId: string;
  name: string;
}

/** The Lead part's state: `chosen` null once removed, `was` the name its line then gives. */
export interface LeadShown {
  chosen: ProposedLead | null;
  was: string;
}

/** What New event opens with when Create event fills it from an enquiry (sc-31232). */
export interface FilledFromEnquiry {
  enquiryId: string;
  client: string;
  typed: EventTyped;
  currencyFrom: CurrencyFrom;
  lead: LeadShown | null;
}

export function filledFromEnquiry(
  organisation: { timezone: string; currency: string },
  enquiry: Enquiry,
  typeWord: (type: EventType) => string,
): FilledFromEnquiry {
  const blank = blankEvent(organisation);
  const filled = eventFromEnquiry(
    {
      clientName: enquiry.clientName ?? '',
      eventType:
        enquiry.eventType != null && isEventType(enquiry.eventType) ? enquiry.eventType : null,
      date: enquiry.date,
      where: enquiry.where,
      budget: enquiry.budget,
      proposedLead: enquiry.proposedLead,
    },
    typeWord,
    CURRENCY_CODES,
    blank.currency,
  );

  return {
    enquiryId: enquiry.id,
    client: enquiry.clientName ?? '',
    typed: {
      ...blank,
      draft: {
        name: filled.name,
        type: filled.type ?? '',
        startDate: filled.date,
        startTime: '',
        endDate: filled.date,
        endTime: '',
      },
      venue: { ...venueDraftOf(null), name: filled.venueName },
      currency: filled.currency,
      hosts: [{ key: 0, name: filled.host }],
    },
    currencyFrom: filled.currencyFrom,
    lead:
      filled.lead == null
        ? null
        : {
            chosen: { membershipId: filled.lead.membershipId, name: filled.lead.name },
            was: filled.lead.name,
          },
  };
}

export function leadRemoved(lead: LeadShown): LeadShown {
  return { chosen: null, was: lead.was };
}

export function leadChosen(person: EnquiryPerson): LeadShown {
  return { chosen: { membershipId: person.membershipId, name: person.name }, was: person.name };
}

/** Create event: New event's own call from Events, the enquiry's with its Lead when filled from one. */
export async function createFrom(
  client: Pick<ApiClient, 'createEvent' | 'createEventFromEnquiry'>,
  organisationId: string,
  body: NewEvent,
  /** `callId` names the assistant's draft a saved field holds unedited (sc-31233). */
  from: { enquiryId: string; lead: LeadShown | null; callId?: string | null } | null,
): Promise<OrganisationEvent> {
  if (from == null) return client.createEvent(organisationId, body);

  const made = await client.createEventFromEnquiry(
    organisationId,
    from.enquiryId,
    body,
    from.lead?.chosen?.membershipId ?? null,
    from.callId ?? null,
  );

  return made.event;
}

/** `notOpen` closes New event over the enquiry as it now is; `forbidden` keeps the form with its line. */
export function createRefusalOf(error: unknown): 'notOpen' | 'forbidden' | null {
  if (!(error instanceof ApiError)) return null;
  if (error.is('enquiry_not_open')) return 'notOpen';

  return error.status === 403 ? 'forbidden' : null;
}

/** Reopen or Close as lost met an enquiry that became an event meanwhile. */
export function staleChangeKey(error: unknown, change: 'reopen' | 'close'): string | null {
  if (!(error instanceof ApiError) || !error.is('enquiry_has_event')) return null;

  return change === 'reopen' ? 'enquiries.event.notReopened' : 'enquiries.event.notClosed';
}

export interface EnquiryEventParts {
  creates: boolean;
  memberLine: boolean;
  became: { id: string; name: string } | null;
  eventDeleted: boolean;
}

export function enquiryEventParts(enquiry: Enquiry): EnquiryEventParts {
  const open = enquiry.status === 'open' && enquiry.erasedAt == null;

  return {
    creates: enquiry.may.createEvent,
    memberLine: open && !enquiry.may.createEvent,
    became: enquiry.status === 'won' ? enquiry.event : null,
    eventDeleted: open && enquiry.eventDeleted,
  };
}

/** Details' last row on an event's Overview: the enquiry it was made from, for whoever sees that enquiry. */
export function fromEnquiryRow(
  from: EventEnquiry | null,
): { client: string; href: `/enquiries/${string}` } | null {
  if (from == null) return null;

  return { client: from.clientName ?? '', href: enquiryHref(from.id) };
}
