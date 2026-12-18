export type RequiredForm = 'newEvent' | 'addGuest';

export type RequiredState = 'start' | 'refused' | 'filled';

export interface FieldMark {
  key: string;
  label: string;
  required: boolean;
  filled: boolean;
}

export interface EventDraft {
  name: string;
  type: string | null;
  hosts: string[];
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  venueName: string;
  venueAddress: string;
  note: string;
  timeZone: string | null;
  currency: string | null;
}

export interface GuestDraft {
  fullName: string;
  greetAs: string;
  email: string;
  mobile: string;
  language: string | null;
  companions: string[];
}

export const EVENT_TYPES = ['Wedding', 'Birthday', 'Corporate', 'Engagement', 'Other'] as const;
export const ZONES = ['Europe/London', 'Africa/Lagos'] as const;
export const CURRENCIES = ['GBP · Pound sterling', 'NGN · Naira'] as const;
export const LANGUAGES = ['English', 'Español', 'Français', 'Português'] as const;
export const SAMPLE_DATE = 'Sat 13 Mar 2027';
export const SAMPLE_START = '14:00';
export const SAMPLE_END = '23:00';

const BLANK_EVENT: EventDraft = {
  name: '',
  type: null,
  hosts: [''],
  startDate: null,
  startTime: null,
  endDate: null,
  endTime: null,
  venueName: '',
  venueAddress: '',
  note: '',
  timeZone: 'Europe/London',
  currency: 'GBP · Pound sterling',
};

const FILLED_EVENT: EventDraft = {
  ...BLANK_EVENT,
  name: 'Adaeze & Tunde’s wedding',
  type: 'Wedding',
  startDate: SAMPLE_DATE,
  startTime: SAMPLE_START,
  endDate: SAMPLE_DATE,
  endTime: SAMPLE_END,
  venueName: 'The Ashcombe Rooms',
};

const BLANK_GUEST: GuestDraft = {
  fullName: '',
  greetAs: '',
  email: '',
  mobile: '',
  language: null,
  companions: [],
};

/** The refused Add guest keeps what was typed: only Full name is missing. */
const TYPED_GUEST: GuestDraft = { ...BLANK_GUEST, email: 'bimpe.adeyemi@gmail.com' };

export function eventStart(state: RequiredState): EventDraft {
  return state === 'filled' ? FILLED_EVENT : BLANK_EVENT;
}

export function guestStart(state: RequiredState): GuestDraft {
  if (state === 'filled') return { ...TYPED_GUEST, fullName: 'Bimpe Adeyemi' };

  return state === 'refused' ? TYPED_GUEST : BLANK_GUEST;
}

function typed(value: string): boolean {
  return value.trim() !== '';
}

/** Host 1 may stay empty on a new event; once a second row is added, every row names a host (newEventHosts, hostProblems). */
export function hostsRequired(hosts: readonly string[]): boolean {
  return hosts.length > 1;
}

/** New event's fields in the order the form shows them, each required as the form's own checks hold it. */
export function eventMarks(draft: EventDraft): FieldMark[] {
  const hostsNeeded = hostsRequired(draft.hosts);

  return [
    { key: 'name', label: 'Event name', required: true, filled: typed(draft.name) },
    { key: 'type', label: 'Type', required: true, filled: draft.type != null },
    ...draft.hosts.map((host, at) => ({
      key: `host-${at}`,
      label: `Host ${at + 1}`,
      required: hostsNeeded,
      filled: typed(host),
    })),
    {
      key: 'starts',
      label: 'Starts',
      required: true,
      filled: draft.startDate != null && draft.startTime != null,
    },
    {
      key: 'ends',
      label: 'Ends',
      required: true,
      filled: draft.endDate != null && draft.endTime != null,
    },
    { key: 'venueName', label: 'Venue name', required: false, filled: typed(draft.venueName) },
    { key: 'venueAddress', label: 'Address', required: false, filled: typed(draft.venueAddress) },
    { key: 'note', label: 'Arrival note', required: false, filled: typed(draft.note) },
    { key: 'timeZone', label: 'Time zone', required: true, filled: draft.timeZone != null },
    { key: 'currency', label: 'Currency', required: true, filled: draft.currency != null },
  ];
}

/** Add guest's fields in form order: only Full name is required; a companion left empty is an unnamed place. */
export function guestMarks(draft: GuestDraft): FieldMark[] {
  return [
    { key: 'fullName', label: 'Full name', required: true, filled: typed(draft.fullName) },
    { key: 'greetAs', label: 'Greet as', required: false, filled: typed(draft.greetAs) },
    { key: 'email', label: 'Email address', required: false, filled: typed(draft.email) },
    { key: 'mobile', label: 'Mobile number', required: false, filled: typed(draft.mobile) },
    { key: 'language', label: 'Language', required: false, filled: draft.language != null },
    ...draft.companions.map((name, at) => ({
      key: `companion-${at}`,
      label: `Companion ${at + 1}`,
      required: false,
      filled: typed(name),
    })),
  ];
}

export function isRequired(marks: readonly FieldMark[], key: string): boolean {
  return marks.find((mark) => mark.key === key)?.required ?? false;
}

/** The labels of the required fields still empty, in form order; a blank optional field is never one. */
export function missingOf(marks: readonly FieldMark[]): string[] {
  return marks.filter((mark) => mark.required && !mark.filled).map((mark) => mark.label);
}

export interface Summary {
  title: string;
  body: string;
}

/** The notice at the form's top after a refused save: the exact count, then each missing label. */
export function summaryOf(missing: readonly string[]): Summary | null {
  if (missing.length === 0) return null;

  return {
    title:
      missing.length === 1
        ? '1 required field is missing'
        : `${missing.length} required fields are missing`,
    body: `${missing.join(', ')}.`,
  };
}

/** What a screen reader says for a field's label: its name, then Required where the form needs it. */
export function spokenLabel(label: string, required: boolean): string {
  return required ? `${label}, required` : label;
}

/** A typed email the form already refuses for its shape; an empty one is fine, as the field is optional. */
export function emailShapeWrong(email: string): boolean {
  const trimmed = email.trim();

  return trimmed !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function formOf(value: string | undefined): RequiredForm | null {
  return value === 'newEvent' || value === 'addGuest' ? value : null;
}

export function stateOf(value: string | undefined): RequiredState {
  return value === 'refused' || value === 'filled' ? value : 'start';
}
