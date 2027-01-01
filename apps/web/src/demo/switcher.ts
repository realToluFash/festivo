import { formatDay, formattingLocale } from '@soirely/domain';
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { type CreateState, NEW_ORG, isCreateState } from './createOrg.ts';
import { E1, E2, E3, type OutsideEvent } from './outsideEvents.ts';
import type { DemoLink } from './settings.ts';

export type Role = 'Owner' | 'Admin' | 'Member';
export type Answer =
  'joined' | 'declined' | 'failed' | 'managed' | 'expired' | 'withdrawn' | 'busy';
export type OfferStanding = 'unasked' | 'asked' | 'unavailable';

export interface Place {
  id: string;
  name: string;
  role: Role;
}

export interface Invitation extends Place {
  inviter: string;
  until: string;
}

export interface Where {
  places: readonly Place[];
  current: string;
  paused: boolean;
  /** The organisation in use asks for two-factor and its deadline has passed (sc-609). */
  overdue: boolean;
  invitations: readonly Invitation[];
  answers: Readonly<Record<string, Answer>>;
  offer: OfferStanding | null;
  switched: { name: string; at: string; takesFocus?: boolean } | null;
  opens: number;
  fresh: readonly string[];
  arrived: string | null;
  /** The account's live grants on other organisations' events (sc-68438). */
  outside: readonly OutsideEvent[];
}

export const SWITCHER_STATES = [
  'closed',
  'populated',
  'one',
  'many',
  'search',
  'no-match',
  'offer',
  'offer-asked',
  'offer-unavailable',
  'invitation',
  'joined',
  'declined',
  'failed',
  'busy',
  'expired',
  'withdrawn',
  'managed',
  'managed-closed',
  'managed-listed',
  'paused',
  'paused-invitation',
  'paused-invitations',
  'paused-alone',
  'overdue',
  'overdue-alone',
  'outside',
  'outside-one-org',
] as const;

export type SwitcherState = (typeof SWITCHER_STATES)[number];

export const OFFER = { id: 'org-ire-weddings', name: 'Ire Weddings', domain: 'ire.events' };
export const PAUSED = {
  id: 'org-casa-lumen',
  name: 'Casa Lumen Eventos',
  initials: 'CL',
  domain: 'casalumen.es',
  since: '2026-11-02',
};

const IRE: Place = { id: 'org-ire-events', name: 'Ire Events', role: 'Owner' };
export const NEW_PLACE: Place = { ...NEW_ORG, role: 'Owner' };

/** The paused membership: in use, named on the pill, never listed in the switcher (sc-85513). */
const PAUSED_PLACE: Place = { id: PAUSED.id, name: PAUSED.name, role: 'Admin' };
const PAUSED_STATES: readonly (SwitcherState | null)[] = [
  'paused',
  'paused-invitation',
  'paused-invitations',
  'paused-alone',
];
/** The states where Ire Events is the only organisation the switcher lists. */
const ONE_ORG: readonly (SwitcherState | null)[] = ['outside-one-org', 'overdue-alone'];

const POPULATED: readonly Place[] = [
  IRE,
  PAUSED_PLACE,
  {
    id: 'org-atelier-celeste-receptions',
    name: 'Atelier Céleste Réceptions et Mariages',
    role: 'Member',
  },
];

const MANY: readonly Place[] = [
  ...POPULATED,
  { id: 'org-harbourlight', name: 'Harbour Light Weddings', role: 'Member' },
  { id: 'org-fiestas-prado', name: 'Fiestas del Prado', role: 'Admin' },
  { id: 'org-maison-ondine-evenements', name: 'Maison Ondine Événements', role: 'Member' },
  { id: 'org-quinta-da-serra-celebracoes', name: 'Quinta da Serra Celebrações', role: 'Member' },
  { id: 'org-northfield-gatherings', name: 'Northfield Gatherings', role: 'Admin' },
  { id: 'org-mar-azul', name: 'Eventos Mar Azul', role: 'Member' },
  { id: 'org-le-petit-salon', name: 'Le Petit Salon', role: 'Member' },
  { id: 'org-bodas-valverde', name: 'Bodas Valverde', role: 'Owner' },
  { id: 'org-lisboa', name: 'Lisboa Encontros', role: 'Member' },
  { id: 'org-kestrel-conferences', name: 'Kestrel Conferences', role: 'Admin' },
  { id: 'org-soirees-du-lac', name: 'Soirées du Lac', role: 'Member' },
  { id: 'org-rio-doce', name: 'Rio Doce Produções', role: 'Member' },
  { id: 'org-banquetes-olivar', name: 'Banquetes Olivar', role: 'Member' },
  { id: 'org-thornbury-hall', name: 'Thornbury Hall Events', role: 'Admin' },
  { id: 'org-atlantico', name: 'Atlântico Comunicações e Eventos', role: 'Member' },
];

export const CELEBRACIONES = 'org-celebraciones-alameda';
export const BLUEBIRD = 'org-bluebird-gatherings';

const CELEBRACIONES_INVITATION: Invitation = {
  id: CELEBRACIONES,
  name: 'Celebraciones Alameda',
  role: 'Member',
  inviter: 'Kemi Adeyemi',
  until: '2026-11-20',
};

export const INVITATIONS: readonly Invitation[] = [
  CELEBRACIONES_INVITATION,
  {
    id: BLUEBIRD,
    name: 'Bluebird Gatherings',
    role: 'Admin',
    inviter: 'Beatriz Lima',
    until: '2026-11-30',
  },
];

export function isSwitcherState(name: string | null): name is SwitcherState {
  return SWITCHER_STATES.some((state) => state === name);
}

export function whereOf(state: SwitcherState | null): Where {
  const answers: Record<string, Answer> =
    state === 'joined'
      ? { [CELEBRACIONES]: 'joined' }
      : state === 'declined'
        ? { [BLUEBIRD]: 'declined' }
        : state === 'failed' || state === 'expired' || state === 'withdrawn' || state === 'busy'
          ? { [BLUEBIRD]: state }
          : state === 'managed'
            ? { [CELEBRACIONES]: 'managed' }
            : state === 'managed-closed' || state === 'managed-listed'
              ? { [CELEBRACIONES]: 'managed', [BLUEBIRD]: 'managed' }
              : {};
  const many = state === 'many' || state === 'search' || state === 'no-match';
  const paused = PAUSED_STATES.includes(state);
  const held = state === 'paused' || state === 'paused-alone' || state === 'overdue';
  const alone = state === 'one' || many || held || ONE_ORG.includes(state);

  return {
    places: many
      ? MANY
      : state === 'paused-alone'
        ? []
        : paused
          ? POPULATED.filter((place) => place.id !== PAUSED.id)
          : state === 'one' || ONE_ORG.includes(state)
            ? [IRE]
            : state === 'joined'
              ? [...POPULATED, joinedPlace(CELEBRACIONES_INVITATION)]
              : POPULATED,
    current: paused ? PAUSED.id : IRE.id,
    paused,
    overdue: state === 'overdue' || state === 'overdue-alone',
    invitations:
      state === 'paused-invitation' ? [CELEBRACIONES_INVITATION] : alone ? [] : INVITATIONS,
    answers,
    offer:
      state === 'offer'
        ? 'unasked'
        : state === 'offer-asked'
          ? 'asked'
          : state === 'offer-unavailable'
            ? 'unavailable'
            : null,
    switched: null,
    opens: 0,
    fresh: [],
    arrived: null,
    outside: state === 'outside' ? [E1, E2, E3] : state === 'outside-one-org' ? [E2] : [],
  };
}

/** Folake owns Ire Events alone, or nothing with `?orgs=none`; `created` has made Lumen Feiras. */
export function creatingOf(state: CreateState | null, none: boolean, at: string): Where {
  const start = { ...whereOf('one'), places: none ? [] : [IRE] };

  return state === 'created' ? madeIn(start, NEW_PLACE, at, none) : start;
}

function madeIn(now: Where, place: Place, at: string, takesFocus: boolean): Where {
  const known = now.places.some((one) => one.id === place.id);

  return {
    ...now,
    places: known ? now.places : [...now.places, place],
    current: place.id,
    paused: false,
    overdue: false,
    switched: { name: place.name, at, takesFocus },
    fresh: known ? now.fresh : [...now.fresh, place.id],
    arrived: place.id,
  };
}

/** What a `?switcher=` state opens with: the panel under its tile, and the search as typed. */
export function openingOf(state: SwitcherState): { panel: string | null; query: string } {
  const panel =
    state === 'offer' || state === 'offer-asked' || state === 'offer-unavailable'
      ? OFFER.id
      : state === 'invitation' || state === 'joined' || state === 'managed'
        ? CELEBRACIONES
        : state === 'declined' ||
            state === 'failed' ||
            state === 'expired' ||
            state === 'withdrawn' ||
            state === 'busy'
          ? BLUEBIRD
          : null;

  return { panel, query: state === 'search' ? 'even' : state === 'no-match' ? 'Belém' : '' };
}

function joinedPlace(invitation: Invitation): Place {
  return { id: invitation.id, name: invitation.name, role: invitation.role };
}

/** sc-73668: one a managed account cannot accept has no answer left to give, so it is listed and never counted. */
export function waiting(where: Where): readonly Invitation[] {
  return where.invitations.filter((one) => {
    const answer = where.answers[one.id];

    return answer == null || answer === 'failed' || answer === 'busy';
  });
}

/** While paused the organisation in use is the paused one, which the switcher does not list. */
export function currentPlace(where: Where): Place {
  if (where.paused) return PAUSED_PLACE;

  return where.places.find((place) => place.id === where.current) ?? IRE;
}

export function untilOf(date: string): string {
  return formatDay(`${date}T12:00:00Z`, formattingLocale('en', navigator.language));
}

export function dayOf(date: string): string {
  return new Intl.DateTimeFormat(formattingLocale('en', navigator.language), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00Z`));
}

/** Paused (sc-85513, as the app's sc-83881): "access paused" in place of the role. */
export function openerLabel(place: Place, count: number, paused = false): string {
  const named = `Organisation: ${place.name}, ${paused ? 'access paused' : `your role ${place.role}`}. Switch organisation`;

  if (count === 0) return named;

  return `${named}. ${count} ${count === 1 ? 'invitation' : 'invitations'} waiting`;
}

let where = whereOf(null);
let billingFrom: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/** sc-222725: the switcher names the organisation as its banner and refusal do while one of them is on the page. */
export function useNamedIre(name: string | null): void {
  useLayoutEffect(() => {
    if (name == null) return;
    const call = (called: string) =>
      change((now) => ({
        ...now,
        places: now.places.map((place) =>
          place.id === IRE.id ? { ...place, name: called } : place,
        ),
      }));
    call(name);

    return () => call(IRE.name);
  }, [name]);
}

export function useWhere(): Where {
  return useSyncExternalStore(
    subscribe,
    () => where,
    () => where,
  );
}

/** The organisation in use holds the account, paused or two-factor overdue, so a stand-in takes its pages. */
export function useHeld(): boolean {
  const where = useWhere();

  return where.paused || where.overdue;
}

/** While the pill names a paused organisation, Settings and the person follow it, and hold no role (sc-86077). */
export function usePaused(): boolean {
  return useWhere().paused;
}

export function isFresh(where: Where): boolean {
  return where.fresh.includes(where.current);
}

export function inNone(where: Where): boolean {
  return where.places.length === 0 && !where.paused;
}

export function change(next: (now: Where) => Where): void {
  where = next(where);
  for (const listener of listeners) listener();
}

export function startSwitcher(state: SwitcherState | null): void {
  where = whereOf(state);
}

export function join(invitation: Invitation): void {
  change((now) => ({
    ...now,
    places: now.places.some((place) => place.id === invitation.id)
      ? now.places
      : [...now.places, joinedPlace(invitation)],
    answers: { ...now.answers, [invitation.id]: 'joined' },
  }));
}

export function decline(invitation: Invitation): void {
  change((now) => ({ ...now, answers: { ...now.answers, [invitation.id]: 'declined' } }));
}

/** The walk's Create: from no organisation the notice takes focus, as main's does. */
export function create(place: Place, at: string, takesFocus: boolean): void {
  change((now) => madeIn(now, place, at, takesFocus));
}

export function colourArrived(): void {
  change((now) => ({ ...now, arrived: null }));
}

/** An event's link (sc-80863): the account as it was before the link, working in Ire Events. Called before anything reads the store. */
export function linkStart(): void {
  where = whereOf(null);
}

export function switchTo(place: Place, at: string): void {
  change((now) => ({
    ...now,
    current: place.id,
    paused: false,
    overdue: false,
    switched: { name: place.name, at },
  }));
}

/** sc-3944's frames from a second organisation on the same billing account: it is the one in use, and a frame from Ire Events puts Ire Events back. Called before anything reads the store. */
export function startBillingFrom(place: Place | null): void {
  if (place == null) {
    if (billingFrom != null && where.current === billingFrom) where = whereOf(null);
    billingFrom = null;
    return;
  }
  const base = whereOf(null);
  where = { ...base, places: [...base.places, place], current: place.id };
  billingFrom = place.id;
}

/** First in a page, before anything reads the store: `?switcher=`, `?create=` and `?orgs=` start it afresh, and a switch is said only on the page it happened on. */
export function useSwitcherStart(): void {
  const [params] = useSearchParams();
  const { pathname } = useLocation();

  useState(() => {
    const state = params.get('switcher');
    const walk = params.get('create');
    const none = params.get('orgs') === 'none';
    if (isSwitcherState(state)) where = whereOf(state);
    else if (isCreateState(walk) || none)
      where = creatingOf(isCreateState(walk) ? walk : null, none, pathname);
    else if (where.switched != null && where.switched.at !== pathname)
      where = { ...where, switched: null };
  });
}

export function ask(): void {
  change((now) => ({ ...now, offer: now.offer === 'unavailable' ? 'unavailable' : 'asked' }));
}

export function notNow(): void {
  change((now) => ({ ...now, offer: null }));
}

export function askToOpen(): void {
  change((now) => ({ ...now, opens: now.opens + 1 }));
}

function switcherLink(state: SwitcherState, name: string): DemoLink {
  return { to: `/demo/events?switcher=${state}`, name };
}

export const SWITCHER_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The menu',
    states: [
      switcherLink('closed', 'Closed, with 2 invitations'),
      switcherLink('populated', 'Open, Ire Events current'),
      switcherLink('one', 'One organisation'),
      switcherLink('many', 'Many, with the search'),
      switcherLink('search', 'The search typed, “even”'),
      switcherLink('no-match', 'No match, “Belém”'),
    ],
  },
  {
    name: 'The offer and the invitations',
    states: [
      switcherLink('offer', 'The offer, unasked'),
      switcherLink('offer-asked', 'The offer, asked'),
      switcherLink('offer-unavailable', 'The offer, unavailable'),
      switcherLink('invitation', 'An invitation, opened'),
      switcherLink('joined', 'An invitation, joined'),
      switcherLink('declined', 'An invitation, declined'),
      switcherLink('failed', 'An invitation, the answer failed'),
      switcherLink('busy', 'An invitation, joining'),
      switcherLink('expired', 'An invitation, refused: expired'),
      switcherLink('withdrawn', 'An invitation, refused: withdrawn'),
      switcherLink('managed', 'An invitation, managed by Ire Events: refused'),
      switcherLink('managed-closed', 'Managed by Ire Events, 2 invitations: no count'),
      switcherLink(
        'managed-listed',
        'Managed by Ire Events, 2 invitations listed, none answerable',
      ),
    ],
  },
  {
    name: 'Access paused',
    states: [
      switcherLink('paused', 'Access paused, the pill names it, none current (sc-85513)'),
      switcherLink('paused-invitation', 'Access paused, 1 invitation waiting'),
      switcherLink('paused-invitations', 'Access paused, 2 invitations waiting'),
      switcherLink(
        'paused-alone',
        'Access paused, no other organisation: Create an organisation (sc-85006, sc-85513)',
      ),
    ],
  },
  {
    name: 'Two-factor overdue',
    states: [
      switcherLink('overdue', 'Two-factor overdue, two other organisations'),
      switcherLink('overdue-alone', 'Two-factor overdue, no other organisation (sc-85006)'),
    ],
  },
  {
    name: 'Events from outside (sc-68438)',
    states: [
      {
        to: '/demo/today?switcher=outside',
        name: 'Three organisations, three events from outside, one under way',
      },
      {
        to: '/demo/today?switcher=outside-one-org',
        name: 'One organisation, one event from outside',
      },
    ],
  },
];
