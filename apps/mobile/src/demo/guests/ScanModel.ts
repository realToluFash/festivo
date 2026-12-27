import { type ErasedList, erasedPeople } from './DoorErased.ts';
import { KEPT } from './DoorRefusals.ts';
import { doorPeople, replyLine } from './GuestsModel.ts';
import { GUESTS, READER, WEDDING, replyByOf } from './GuestsSample.ts';
import {
  E2,
  NOW,
  NO_ORG_HOME,
  type OutsideState,
  WORDS,
  type WayBack,
  backTo,
  outsideOf,
  wayBack,
} from '../outsideEvents/OutsideModel.ts';
import { REPLY_WORD, type ReplyKind, W, say } from './GuestsWords.ts';

/** sc-1301's scanner, by guests-a-spec §19's ?state=: each result the boards draw. */
export const SCAN_STATES = [
  'scanning',
  'valid',
  'arrivedFromScan',
  'validHeld',
  'validNoSection',
  'validNoChair',
  'alreadyArrived',
  'notComingNow',
  'notOnList',
  'offline',
  'offlineValid',
  'offlineNotOnList',
  'offlineNoList',
  'cameraOff',
  'erasedScanning',
  'erasedHost',
  'erasedArrived',
  'allErasedScanning',
  'accessEnded',
  'accessEndedOther',
  'accessEndedMember',
] as const;

export type ScanState = (typeof SCAN_STATES)[number];

export const scanStateOf = (value: string | undefined): ScanState | null =>
  SCAN_STATES.find((state) => state === value) ?? null;

/** The offline strip's count of arrivals kept on this device: the boards draw 12, 1 and 0. */
export const WAITING = [12, 1, 0] as const;

export function waitingOf(value: string | undefined): number {
  const asked = Number(value);
  return (WAITING as readonly number[]).includes(asked) ? asked : WAITING[0];
}

/** How many offline arrivals had no sync confirmation when the event was refused (sc-203584): none unless &unsynced= asks. */
export const UNSYNCED = [0, 1, 2] as const;

export function unsyncedOf(value: string | undefined): number {
  return UNSYNCED.find((count) => String(count) === value) ?? 0;
}

export const NOW_AT = '18:41';
export const OFFLINE_SINCE = '18:31';

export const CAMERA_TOP = 56;
export const UPRIGHT_FINDER = 340;
export const FINDER_GAP = 18;
export const PHONE_FINDER = 248;
export const PHONE_FINDER_LEAST = 200;
export const HINT = 36;

/** The viewfinder under a stacked top: its full size, or 30% of the window's height where that is less. */
export function stackedFinder(height: number): number {
  return Math.min(UPRIGHT_FINDER, Math.round(height * 0.3));
}

/** A phone's viewfinder under a stacked top: the room it is left, between its least and its full size. */
export function phoneStackedFinder(room: number): number {
  return Math.max(PHONE_FINDER_LEAST, Math.min(PHONE_FINDER, Math.floor(room)));
}

/** Where the viewfinder starts on an upright iPad, centred with its hint in the room under the top bar. */
export function uprightFinderTop(height: number, insetTop: number): number {
  const top = insetTop + CAMERA_TOP;
  return top + (height - top - UPRIGHT_FINDER - FINDER_GAP - HINT) / 2;
}

export interface Scanned {
  key: string;
  name: string;
  kind: ReplyKind;
  when: string | null;
  companion: boolean;
  arrivedAt: string | null;
  by: string | null;
  erased?: boolean;
}

export type ScanResult =
  | { kind: 'guest'; people: Scanned[]; twice: boolean }
  | { kind: 'notOnList' }
  | { kind: 'noList' }
  | { kind: 'cameraOff' }
  | { kind: 'accessEnded'; way: WayBack; unsynced: number };

/** The codes the demo's camera reads in turn, each the guest a board draws: a code holds the guest and nothing else. */
export const READS = ['ines', 'folasade', 'musa', 'camille', null] as const;

/** The list each state scans against once some of its guests are erased (sc-213108). */
const ERASED_IN: Partial<Record<ScanState, ErasedList>> = {
  erasedScanning: 'mixed',
  erasedHost: 'mixed',
  erasedArrived: 'mixed',
  allErasedScanning: 'all',
};

export function erasedIn(state: ScanState | null): ErasedList | null {
  return state == null ? null : (ERASED_IN[state] ?? null);
}

function peopleOf(key: string, erased: ErasedList | null): Scanned[] {
  const g = GUESTS.find((one) => one.key === key);
  if (g == null) throw new Error(`The sample has ${key}.`);
  return (erased == null ? doorPeople() : erasedPeople(erased))
    .filter((p) => p.key === key || p.key.startsWith(`${key}.`))
    .flatMap((p) =>
      p.kind === 'walkin'
        ? []
        : [
            {
              key: p.key,
              name: p.name,
              kind: p.kind,
              when: p.companion ? null : g.when,
              companion: p.companion,
              arrivedAt: p.arrivedAt,
              by: p.by,
              ...(p.erased && { erased: true }),
            },
          ],
    );
}

/** What the code read brings up: the guest and their companions, or the one answer for any code not on the list. An erased guest's code is deleted with their details, so it is one of those. */
export function readOf(key: string | null, erased: ErasedList | null = null): ScanResult {
  if (key == null) return { kind: 'notOnList' };
  const people = peopleOf(key, erased);
  if (people[0]?.erased) return { kind: 'notOnList' };
  return { kind: 'guest', people, twice: people[0]?.arrivedAt != null };
}

/** The code each state shows read (null: one not on the list); a state with none read yet is absent. The one table resultOf and the next read share. */
const READ_IN: Partial<Record<ScanState, string | null>> = {
  valid: 'ines',
  arrivedFromScan: 'ines',
  validHeld: 'folasade',
  validNoSection: 'kwame',
  validNoChair: 'marta',
  alreadyArrived: 'musa',
  notComingNow: 'camille',
  notOnList: null,
  offlineValid: 'ines',
  offlineNotOnList: null,
  erasedHost: 'ines',
  erasedArrived: 'musa',
};

export function lineOf(p: Scanned, locale: string, twice: boolean): string {
  if (p.arrivedAt != null) {
    const at = say.arrivedAt(p.arrivedAt, p.by);
    if (p.companion) return say.companionOf(at);
    return twice ? at : `${REPLY_WORD[p.kind]} · ${at}`;
  }
  if (p.companion) return p.kind === 'held' ? W.companionHeld : say.companionOf(REPLY_WORD[p.kind]);
  const g = p.kind === 'notcoming' ? GUESTS.find((one) => one.key === p.key) : undefined;
  return g == null ? REPLY_WORD[p.kind] : replyLine(g, locale, replyByOf(WEDDING));
}

export function scannedOf(state: ScanState | null): string | null | undefined {
  return state != null && Object.hasOwn(READ_IN, state) ? READ_IN[state] : undefined;
}

/** Who each refused state is: João with this event only, João with others, or a member. */
const REFUSED_TO: Partial<Record<ScanState, OutsideState>> = {
  accessEnded: 'one',
  accessEndedOther: 'several',
  accessEndedMember: 'inside-member',
};

/** The way on from a refused event, by sc-68438's rule: Events for a member, else the event they still have, else Continue. */
export function wayOnOf(way: WayBack): { label: string; href: string } {
  if (way.kind === 'events') return { label: W.backToEvents, href: '/demo/events' };
  if (way.kind === 'continue') return { label: WORDS.continue, href: NO_ORG_HOME };
  return {
    label: backTo(way.event.name),
    href: `/demo/outside-events?state=several&ended=${E2.id}`,
  };
}

/** Nothing of the event shows without its list: no camera, count, card or offline strip. */
export function isClosed(state: ScanState | null): boolean {
  return state === 'offlineNoList' || isRefused(state);
}

/** A refused event has no Check-in to go back to: the answer's button is the only way on. */
export function isRefused(state: ScanState | null): boolean {
  return refusedTo(state) != null;
}

function refusedTo(state: ScanState | null): OutsideState | undefined {
  return state == null ? undefined : REFUSED_TO[state];
}

export function resultOf(state: ScanState | null, unsynced = 0): ScanResult | null {
  if (state === 'offlineNoList') return { kind: 'noList' };
  if (state === 'cameraOff') return { kind: 'cameraOff' };
  const refused = refusedTo(state);
  if (refused != null)
    return { kind: 'accessEnded', way: wayBack(outsideOf(refused), E2.id, null, NOW), unsynced };
  const key = scannedOf(state);
  if (key === undefined) return null;
  const erased = erasedIn(state);
  if (key != null && erased != null)
    return { kind: 'guest', people: peopleOf(key, erased), twice: false };
  const read = readOf(key);
  if (state !== 'arrivedFromScan' || read.kind !== 'guest') return read;
  const [host, ...rest] = read.people;
  if (host == null) return read;
  return { ...read, people: [{ ...host, arrivedAt: NOW_AT, by: READER }, ...rest] };
}

/** What a screen reader hears of a refusal: the warning in the same breath, so it is said once. */
export function refusedSaid(unsynced: number): string {
  if (unsynced === 0) return W.eventUnavailable;
  return `${W.eventUnavailable}. ${say.unsyncedArrivals(unsynced)}. ${W.askCheckCount}`;
}

export function isOffline(state: ScanState | null): boolean {
  return (
    state === 'offline' ||
    state === 'offlineValid' ||
    state === 'offlineNotOnList' ||
    state === 'offlineNoList'
  );
}

/** The next code the demo's camera reads after this one, so Scan the next code walks every result. */
export function nextRead(last: string | null | undefined): string | null {
  const at = last === undefined ? -1 : READS.indexOf(last as (typeof READS)[number]);
  return READS[(at + 1) % READS.length] ?? null;
}

/** Words to read out and the tap they answer: a new tap says them again, even in the same words (useReadOut's answer). */
export interface Told {
  words: string;
  tap: number;
}

export function tell(before: Told | null, words: string): Told {
  return { words, tap: (before?.tap ?? 0) + 1 };
}

/** Where Check-in was opened from, so its back reads ‹ Your night or ‹ Guests. */
export type DoorFrom = 'guests' | 'night';

export function doorFromOf(param: string | undefined): DoorFrom {
  return param === 'night' ? 'night' : 'guests';
}

/** Check-in at the door, keeping &from=night, the erased list and the refused warning through the scanner and back. */
export function doorHref(from: DoorFrom, erased: ErasedList | null = null): string {
  const state = erased == null ? 'door' : `${erased}Erased`;
  return `/demo/guests/check-in?state=${state}&refused=${KEPT}${from === 'night' ? '&from=night' : ''}`;
}

export function scanHref(from: DoorFrom, erased: ErasedList | null = null): string {
  const state = { mixed: 'erasedScanning', all: 'allErasedScanning', none: 'scanning' }[
    erased ?? 'none'
  ];
  return `/demo/guests/scan?state=${state}&refused=${KEPT}${from === 'night' ? '&from=night' : ''}`;
}

/** Search by name's way back to Check-in: each tap its own ask, so a second tap focuses the search again. */
export function searchHref(tap: number, from: DoorFrom, erased: ErasedList | null = null): string {
  return `${doorHref(from, erased)}&focus=search&tap=${tap}`;
}

export function searchAskOf(params: { focus?: string; tap?: string }): string | null {
  return params.focus === 'search' ? (params.tap ?? '0') : null;
}
