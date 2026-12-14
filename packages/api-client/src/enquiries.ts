export const ENQUIRY_STATUSES = ['open', 'won', 'lost'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const ENQUIRY_REACHES = ['phone_call', 'whatsapp', 'text_message', 'email'] as const;
export type EnquiryReach = (typeof ENQUIRY_REACHES)[number];

export const ENQUIRY_SOURCES = [
  'phone_call',
  'whatsapp',
  'instagram',
  'referral',
  'website',
  'event_or_fair',
  'other',
] as const;
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];

export const ENQUIRY_LOST_REASONS = [
  'chose_someone_else',
  'budget',
  'date_not_available',
  'stopped_replying',
  'not_going_ahead',
  'other',
] as const;
export type EnquiryLostReason = (typeof ENQUIRY_LOST_REASONS)[number];

/** Someone an enquiry is assigned to; null wherever it is read is Not assigned. */
export interface EnquiryPerson {
  membershipId: string;
  name: string;
  you: boolean;
}

export const CONSULTATION_HOWS = ['in_person', 'video_call', 'phone_call'] as const;
export type ConsultationHow = (typeof CONSULTATION_HOWS)[number];

export const CONSULTATION_LENGTHS = [15, 30, 45, 60, 90, 120] as const;

/** Held from its start; Next is the earliest neither started nor cancelled; a cancelled one stays Cancelled. */
export type ConsultationStatus = 'next' | 'booked' | 'held' | 'cancelled';

/** A consultation on an enquiry (sc-31228). Instants are UTC; `timeZone` is the one it was booked in. */
export interface Consultation {
  id: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  minutes: number;
  how: ConsultationHow;
  where: string | null;
  link: string | null;
  /** Null is Nobody leading: whoever led it has left. */
  ledBy: EnquiryPerson | null;
  status: ConsultationStatus;
  /** The message Tell {client} writes (sc-37133); null where it is not offered, from its start on. */
  told: ConsultationTold | null;
  /** The zone's city, CLDR's, in each of the four languages a message is written in. */
  cities: Record<'en' | 'es' | 'fr' | 'pt', string>;
  may: { change: boolean };
}

export const CONSULTATION_TOLD = ['booked', 'changed', 'cancelled'] as const;
export type ConsultationTold = (typeof CONSULTATION_TOLD)[number];
export const TELL_WAYS = ['whatsapp', 'email', 'copy'] as const;
export type TellWay = (typeof TELL_WAYS)[number];

/** What Book a consultation and Change send: the whole form. `date` is YYYY-MM-DD and `time` HH:MM, read in `timeZone`. */
export interface ConsultationInput {
  date: string;
  time: string;
  timeZone: string;
  minutes: number;
  how: ConsultationHow;
  where: string | null;
  link: string | null;
  /** A membership id; an Owner's or an Admin's to send, the enquiry's assignee when left out. */
  ledBy?: string | null;
}

/** One line on the Calendar: never cancelled, and none off a plan with enquiries. */
export interface CalendarConsultation {
  id: string;
  enquiryId: string;
  /** Null once its enquiry is erased (sc-31235). */
  clientName: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
}

export interface EnquiryRow {
  nextConsultation: { startsAt: string; timeZone: string } | null;
  id: string;
  status: EnquiryStatus;
  /** Null once erased (sc-31235). */
  clientName: string | null;
  eventType: string | null;
  /** YYYY-MM-DD; null once erased, when only `month` is kept. */
  date: string | null;
  /** YYYY-MM, an erased enquiry's date (sc-31235); null on any other. */
  month: string | null;
  assignedTo: EnquiryPerson | null;
  changedAt: string;
  /** When the client's details were erased, 12 months after the last change (sc-31235). */
  erasedAt: string | null;
  /** YYYY-MM-DD: an Open enquiry's erasure day, from 30 days before it; null otherwise. */
  erasesOn: string | null;
}

export interface EnquiryList {
  status: EnquiryStatus;
  /** True for a Member always, and for an Owner or an Admin who asked for their own. */
  mine: boolean;
  counts: Record<EnquiryStatus, number>;
  enquiries: EnquiryRow[];
  may: { assign: boolean };
}

/** Every match across Open, Won and Lost (sc-42749), each tab in its own order, scoped as the list is. */
export interface EnquirySearchResults {
  mine: boolean;
  total: number;
  counts: Record<EnquiryStatus, number>;
  results: Record<EnquiryStatus, EnquiryRow[]>;
  may: { assign: boolean };
}

export interface EnquiryNote {
  id: string;
  text: string;
  author: { name: string; you: boolean } | null;
  writtenAt: string;
  editedAt: string | null;
}

export interface Enquiry extends EnquiryRow {
  /** `number` is E.164. */
  phone: { number: string; countryCode: string | null } | null;
  email: string | null;
  bestWay: EnquiryReach | null;
  guests: number | null;
  where: string | null;
  /** `amount` is written in major units, as "30000" or "120.50". */
  budget: { amount: string; currency: string } | null;
  foundVia: EnquirySource | null;
  lost: { reason: EnquiryLostReason; line: string | null } | null;
  createdAt: string;
  /** When it was closed as lost; null while Open or Won. */
  closedAt: string | null;
  /** Empty to someone who only leads a consultation on it. */
  notes: EnquiryNote[];
  consultations: Consultation[];
  /** A Member who is not assigned it and leads one of its consultations: they read it and change nothing. */
  readsAsLeader: boolean;
  /** The event it became, while it is Won (sc-31232). */
  event: { id: string; name: string } | null;
  /** Open again because the event it became was deleted. */
  eventDeleted: boolean;
  /** Who Create event proposes as the event's Lead: the assigned Member while active, never an Owner or an Admin; null unless `may.createEvent`. */
  proposedLead: EnquiryPerson | null;
  /** `delete` is an Owner's or an Admin's, on anything not Won (sc-31235); `createEvent` theirs on an Open one (sc-31232). */
  may: {
    edit: boolean;
    assign: boolean;
    delete: boolean;
    book: boolean;
    chooseLeader: boolean;
    createEvent: boolean;
  };
}

/** The enquiry an event was made from, named on its Overview only to someone who sees that enquiry (sc-31232). */
export interface EventEnquiry {
  id: string;
  clientName: string | null;
}

/** What New enquiry and an edit send; on an edit, a key left out is left as it is. */
export interface EnquiryFieldsInput {
  clientName: string;
  phoneNumber: string | null;
  phoneCountryCode: string | null;
  email: string | null;
  bestWay: EnquiryReach | null;
  eventType: string | null;
  date: string | null;
  guests: number | null;
  where: string | null;
  budgetAmount: string | null;
  budgetCurrency: string | null;
  foundVia: EnquirySource | null;
}

export interface NewEnquiryInput extends EnquiryFieldsInput {
  note: string | null;
  /** A membership id; an Owner or an Admin only, a Member's own is always theirs. */
  assignedTo: string | null;
}

export type EnquiryEdit = Partial<EnquiryFieldsInput> & { assignedTo?: string | null };

/** The same client's Open enquiry, before Save. `enquiry` is null when the viewer may not see it: then it is named to nobody. */
export interface SameClientMatch {
  by: 'phone' | 'email';
  enquiry: { id: string; clientName: string; assignedTo: string | null } | null;
}

export interface SameClientQuery {
  phoneNumber: string | null;
  phoneCountryCode: string | null;
  email: string | null;
  except: string | null;
}
