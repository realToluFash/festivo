/** Enquiries, as the API answers them (sc-31226): `EnquirySerialiser` in services/api. What the viewer may do travels with each answer. */

export const ENQUIRY_STATUSES = ['open', 'won', 'lost'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

/** Best way to reach them, in the form's order. */
export const ENQUIRY_REACHES = ['phone_call', 'whatsapp', 'text_message', 'email'] as const;
export type EnquiryReach = (typeof ENQUIRY_REACHES)[number];

/** How they found you, in the form's order. */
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

/** Why it was lost, in Close as lost's order. */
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

export interface EnquiryRow {
  id: string;
  status: EnquiryStatus;
  clientName: string;
  /** One of New event's types, as `EventType` in @soirely/domain. */
  eventType: string | null;
  /** YYYY-MM-DD. */
  date: string | null;
  assignedTo: EnquiryPerson | null;
  changedAt: string;
}

export interface EnquiryList {
  status: EnquiryStatus;
  /** True for a Member always, and for an Owner or an Admin who asked for their own. */
  mine: boolean;
  counts: Record<EnquiryStatus, number>;
  enquiries: EnquiryRow[];
  may: { assign: boolean };
}

export interface EnquiryNote {
  id: string;
  text: string;
  /** Null once its author's account is gone. */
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
  /** Newest first. */
  notes: EnquiryNote[];
  may: { edit: boolean; assign: boolean };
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
  /** What they have in mind: saved as the first note unless blank. */
  note: string | null;
  /** A membership id; an Owner or an Admin only, a Member's own is always theirs. */
  assignedTo: string | null;
}

export type EnquiryEdit = Partial<EnquiryFieldsInput> & { assignedTo?: string | null };

/** The same client's Open enquiry, before Save. `enquiry` is null when the viewer may not see it: then it is named to nobody. */
export interface SameClientMatch {
  by: 'phone' | 'email';
  /** `assignedTo` is the assignee's name, null when nobody has it. */
  enquiry: { id: string; clientName: string; assignedTo: string | null } | null;
}

export interface SameClientQuery {
  phoneNumber: string | null;
  phoneCountryCode: string | null;
  email: string | null;
  /** The enquiry being edited, which is never its own match. */
  except: string | null;
}
