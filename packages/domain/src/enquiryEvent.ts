import { EVENT_NAME_MAXIMUM, type EventType, VENUE_NAME_MAXIMUM } from './events.ts';
import { HOST_NAME_MAXIMUM } from './hosts.ts';
import { cutVisible } from './visibleText.ts';

/** What New event reads from an enquiry, as both clients hold it from the API's enquiry page. */
export interface EnquiryForEvent {
  clientName: string;
  eventType: EventType | null;
  /** YYYY-MM-DD. */
  date: string | null;
  where: string | null;
  budget: { currency: string } | null;
  proposedLead: { membershipId: string; name: string } | null;
}

export type CurrencyFrom = 'budget' | 'organisation';

/** New event's fields as an enquiry fills them (sc-31232): never its guests, budget amount, contact, source or notes, and nothing guessed. */
export interface EventFromEnquiry {
  name: string;
  type: EventType | null;
  /** The day both Starts and Ends open on, their times left for the person; '' with no date. */
  date: string;
  venueName: string;
  host: string;
  currency: string;
  currencyFrom: CurrencyFrom;
  lead: { membershipId: string; name: string } | null;
}

export function eventFromEnquiry(
  enquiry: EnquiryForEvent,
  typeWord: (type: EventType) => string,
  offered: readonly string[],
  organisationCurrency: string,
): EventFromEnquiry {
  const named =
    enquiry.eventType == null
      ? enquiry.clientName
      : `${enquiry.clientName} · ${typeWord(enquiry.eventType)}`;
  const budgetCurrency = enquiry.budget?.currency ?? null;
  const fromBudget = budgetCurrency != null && offered.includes(budgetCurrency);

  return {
    name: cutVisible(named, EVENT_NAME_MAXIMUM),
    type: enquiry.eventType,
    date: enquiry.date ?? '',
    venueName: enquiry.where == null ? '' : cutVisible(enquiry.where, VENUE_NAME_MAXIMUM),
    host: cutVisible(enquiry.clientName, HOST_NAME_MAXIMUM),
    currency: fromBudget ? budgetCurrency : organisationCurrency,
    currencyFrom: fromBudget ? 'budget' : 'organisation',
    lead: enquiry.proposedLead,
  };
}

export function enquiryEventRefusalOf(error: {
  status: number;
  code: string;
}): 'notOpen' | 'forbidden' | null {
  if (error.code === 'enquiry_not_open') return 'notOpen';
  if (error.status === 403 || (error.status === 404 && error.code === 'not_found')) {
    return 'forbidden';
  }

  return null;
}
