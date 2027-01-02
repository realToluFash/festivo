import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import { detailsIn } from '../guestPage/guestsKept.ts';
import { type Told, isTheWedding } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  type Visit,
  guestsIn,
  keepLetters,
  openEvent,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { TALKS, talksOf } from './talkSample.ts';
import type { Talks } from './talks.ts';
import { type Flow, type Guests, reduce, shut, startFlow } from './writeFlow.ts';
import type { Person, To } from './writeRules.ts';
import type { StateKey } from './writeStates.ts';
import { BALANCE, type EventFacts, GROUPS, byName } from './writeSample.ts';

/** Whom a reminder asks: everybody who has not replied, or the one guest whose page it is sent from. */
export const NOT_REPLIED = 'noReply';

export function writeHref(
  id: string,
  asked: string | null,
  language: string,
  /** Opens with that state’s words typed. */
  typed: StateKey | null = null,
): string {
  const to = asked == null ? '' : `&to=${encodeURIComponent(asked)}`;
  const state = typed == null ? '' : `&state=${typed}`;

  return `/demo/write-to-guests?event=${encodeURIComponent(id)}${to}${state}&words=${language}`;
}

/** Messages, from the event's other areas. */
export function messagesWay({ event }: Told, language: string): string {
  return writeHref(event.id, null, language);
}

/** Who has written, as many as the event's Overview counts. */
function talksIn(visit: Visit, id: string, people: readonly Person[]): Talks {
  const told = visit.events[id]?.told;
  const waiting = told?.waiting ?? 0;
  if (told == null || waiting === 0) return [];

  return isTheWedding(told.event) ? TALKS : talksOf(people, waiting, told.now);
}

const GROUP_IDS = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

function personOf(visit: Visit, id: string, guest: Guest): Person {
  const { email, mobile, optOuts, whatsAppConsent, greetAs, messageLanguage } = detailsIn(
    visit,
    id,
    guest,
  );

  return {
    id: guest.id,
    name: guest.name,
    standing: stateOf(guest),
    group: GROUP_IDS.find((key) => GROUPS[key] === guest.group) ?? null,
    email: email ?? null,
    emailStopped: optOuts?.email != null,
    mobile: mobile != null,
    whatsApp: mobile != null && whatsAppConsent != null,
    greetAs: greetAs ?? null,
    language: (['es', 'fr', 'pt'] as const).find((one) => one === messageLanguage) ?? 'en',
    companions: guest.companions.length,
    walkIn: false,
  };
}

export function factsOf({ event, now }: Told, people: readonly Person[]): EventFacts {
  return {
    name: event.name,
    hosts: event.hosts,
    venue: event.venue?.name ?? null,
    zone: event.timeZone,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    now,
    groups: GROUP_IDS.filter((key) => people.some((person) => person.group === key)),
  };
}

/** Offline, Send and Schedule are refused as the box draws it, and what is written stays. */
function readIn(visit: Visit, id: string): Guests {
  const added = (guestsIn(visit, id) ?? []).map((guest) => personOf(visit, id, guest));

  return {
    people: byName(added),
    added,
    refusals: visit.events[id]?.told.offlineAsOf == null ? 0 : Number.MAX_SAFE_INTEGER,
  };
}

/** The event's messages as they were left, with a blank one open where a reminder was asked for. */
export function flowIn(visit: Visit, id: string, asked: string | null, wire = ''): Flow {
  const read = readIn(visit, id);
  const flow = startFlow({
    ...read,
    talks: talksIn(visit, id, read.people),
    saved: [],
    balance: BALANCE,
    ...visit.letters[id],
  });
  if (asked == null) return flow;
  const to: To =
    asked === NOT_REPLIED
      ? { kind: 'preset', preset: NOT_REPLIED }
      : { kind: 'chosen', ids: [asked] };

  return {
    ...reduce(reduce(flow, { do: 'new' }), { do: 'write', part: { to, wire } }),
    page: { kind: 'compose', asked: true },
  };
}

export interface Box {
  seen: Seen;
  flow: Flow;
  facts: EventFacts;
  keep: (flow: Flow) => void;
  isPast: () => boolean;
  /** Takes the guests as the visit now has them into the message that is open. */
  read: () => Guests;
}

/** An event's box, for as long as its page is open. One opened over it keeps the event's messages from then on; this one is past, and is opened again when it is gone back to. */
export function openBox(event: string, asked: string | null, wire?: string): Box {
  const seen = openEvent(event);
  const flow = flowIn(visitNow(), event, asked, wire);
  const readFrom = (visit: Visit) => [
    visit.events[event]?.told,
    guestsIn(visit, event),
    visit.pages[event],
  ];
  let read = readFrom(visitNow());
  let mine: Visit['letters'][string] | null = null;
  const lost = () => mine != null && visitNow().letters[event] !== mine;

  return {
    seen,
    flow,
    facts: factsOf(seen.told, flow.people),
    keep: (left) => {
      if (lost()) return;
      mine = shut(left);
      keepLetters(event, mine);
    },
    isPast: () => lost() || readFrom(visitNow()).some((one, at) => one !== read[at]),
    read: () => {
      read = readFrom(visitNow());

      return readIn(visitNow(), event);
    },
  };
}
