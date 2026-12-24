import { type CalendarConsultation, calendarDays } from '@soirely/domain';

import type { Days } from '../../kit/calendar.ts';
import type { Place } from '../OrgSwitcherModel.ts';
import { type Consultation, SAMPLE as BOOKED, endOf } from '../enquiries/ConsultationsModel.ts';
import { ENQUIRIES, type Enquiry, PEOPLE } from '../enquiries/EnquiriesModel.ts';
import { EVENTS, type SampleEvent } from '../events/EventsSample.ts';
import {
  type CalEvent,
  type CalendarState,
  NOW,
  type Show,
  calendarEvents,
  needsDays,
} from './CalendarModel.ts';

interface Booking {
  enquiry: Enquiry;
  consultation: Consultation;
}

export interface CalendarOrg {
  place: Place;
  plan: 'enterprise' | 'free';
  events: readonly SampleEvent[];
  bookings: readonly Booking[];
}

function enquiry(id: string): Enquiry {
  const found = ENQUIRIES.find((one) => one.id === id);
  if (found == null) throw new Error(`No sample enquiry is ${id}.`);

  return found;
}

const LUCIA = enquiry('enq-lucia');
const FEMI = enquiry('enq-femi');
const CHINEDU = enquiry('enq-chinedu');

const WITH_EVENTS: CalendarOrg = {
  place: { id: 'org-ire-events', name: 'Ire Events', role: 'Owner' },
  plan: 'enterprise',
  events: EVENTS,
  bookings: [
    { enquiry: LUCIA, consultation: BOOKED.next },
    { enquiry: LUCIA, consultation: BOOKED.later },
  ],
};

const CASA_LUMEN: Place = { id: 'org-casa-lumen', name: 'Casa Lumen Eventos', role: 'Admin' };

const ONLY: CalendarOrg = {
  place: CASA_LUMEN,
  plan: 'enterprise',
  events: [],
  bookings: [{ enquiry: CHINEDU, consultation: BOOKED.only }],
};

const NEXT_MONTH: CalendarOrg = {
  ...ONLY,
  bookings: [{ enquiry: CHINEDU, consultation: BOOKED.nextMonth }],
};

const NOT_YOURS: CalendarOrg = {
  place: {
    id: 'org-atelier-celeste-receptions',
    name: 'Atelier Céleste Réceptions et Mariages',
    role: 'Member',
  },
  plan: 'enterprise',
  events: [],
  bookings: [{ enquiry: FEMI, consultation: { ...BOOKED.only, ledBy: PEOPLE.tunde.id } }],
};

const CANCELLED: CalendarOrg = {
  ...ONLY,
  bookings: [{ enquiry: CHINEDU, consultation: { ...BOOKED.only, cancelled: true } }],
};

const FREE: CalendarOrg = { ...ONLY, plan: 'free' };

const ORGS: Partial<Record<CalendarState, readonly [CalendarOrg, CalendarOrg]>> = {
  consultationOnly: [ONLY, WITH_EVENTS],
  consultationAgenda: [ONLY, WITH_EVENTS],
  consultationNextMonth: [NEXT_MONTH, WITH_EVENTS],
  consultationSwitch: [WITH_EVENTS, NEXT_MONTH],
  consultationMixed: [WITH_EVENTS, ONLY],
  consultationNotYours: [NOT_YOURS, WITH_EVENTS],
  consultationCancelled: [CANCELLED, WITH_EVENTS],
  consultationFree: [FREE, WITH_EVENTS],
};

const PLACES = new Map(
  Object.values(ORGS).map((orgs) => [orgs, orgs.map(({ place }) => place)] as const),
);

export function orgsOf(state: CalendarState | null) {
  return state == null ? null : (ORGS[state] ?? null);
}

/** The same list each time, so the switcher is not started again by a render. */
export function placesOf(state: CalendarState | null): readonly Place[] | null {
  const orgs = orgsOf(state);

  return orgs == null ? null : (PLACES.get(orgs) ?? null);
}

/** sc-31228's rule: Owners and Admins read every one, a Member the ones they lead or whose enquiry is theirs. */
export function readableIn({ place, plan, bookings }: CalendarOrg): CalendarConsultation[] {
  if (plan === 'free') return [];
  const reader = PEOPLE.folake.id;

  return bookings
    .filter(
      ({ enquiry, consultation }) =>
        !consultation.cancelled &&
        (place.role !== 'Member' || enquiry.assignedTo === reader || consultation.ledBy === reader),
    )
    .map(({ enquiry, consultation }) => ({
      id: consultation.id,
      enquiryId: enquiry.id,
      clientName: enquiry.client,
      startsAt: consultation.startsAt,
      endsAt: endOf(consultation),
      timeZone: consultation.timeZone,
    }));
}

export interface OrgCalendar {
  events: readonly CalEvent[];
  consultations: readonly CalendarConsultation[];
}

export function calendarOf(org: CalendarOrg): OrgCalendar {
  return { events: calendarEvents(org.events, NOW, 'owner'), consultations: readableIn(org) };
}

export function orgDays({ events, consultations }: OrgCalendar, show: Show): Days {
  return show === 'needs' ? needsDays(events) : calendarDays(events, show, NOW, consultations);
}

const STAND_IN = calendarEvents(EVENTS.slice(0, 1), NOW);

/** The board counts only events before it hides Show, so one, never drawn, stands in for a reader with only consultations. */
export function countedIn({ events, consultations }: OrgCalendar): readonly CalEvent[] {
  return events.length === 0 && consultations.length > 0 ? STAND_IN : events;
}

function at(state: CalendarState, title: string, what: string) {
  return { title: `Calendar · ${title}`, what, href: `/demo/calendar?state=${state}` };
}

export const CALENDAR_ORG_BOARDS: readonly { title: string; what: string; href: string }[] = [
  at('consultationOnly', 'only a consultation', 'Month, Nov 19; Show stays under every option'),
  at('consultationAgenda', 'only a consultation, Agenda', 'Its row on Nov 19, and Show'),
  at('consultationNextMonth', 'only one next month', 'November empty, the consultation on Dec 9'),
  at(
    'consultationSwitch',
    'switching with Events only',
    'From Ire Events to Casa Lumen Eventos, Show kept',
  ),
  at('consultationMixed', 'events and consultations', 'Every kind of row, under each option'),
  at('consultationNotYours', 'someone else’s consultation', 'A Member sees the first-run card'),
  at('consultationCancelled', 'only a cancelled one', 'The first-run card'),
  at('consultationFree', 'a Free organisation', 'The first-run card'),
];
