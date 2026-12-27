import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import { detailsIn } from '../guestPage/guestsKept.ts';
import { hrefOf } from '../overviewStages/overviewStagesRules.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';
import { type Visit, guestsIn } from '../overviewStages/overviewStagesVisit.ts';
import { type Flow, reduce, startFlow } from './writeFlow.ts';
import type { Person, To } from './writeRules.ts';
import { BALANCE, type EventFacts, GROUPS, byName } from './writeSample.ts';

/** Whom a reminder asks: everybody who has not replied, or the one guest whose page it is sent from. */
export const NOT_REPLIED = 'noReply';

export function writeHref(id: string, asked: string | null, language: string): string {
  const to = asked == null ? '' : `&to=${encodeURIComponent(asked)}`;

  return `/demo/write-to-guests?event=${encodeURIComponent(id)}${to}&words=${language}`;
}

/** Messages, from the event's other areas: its box once something was written in it. The conversations an event has are not drawn, so until then it is explained. */
export function messagesWay(visit: Visit, told: Told, language: string): string {
  const { id } = told.event;
  const { drafts = [], messages = [] } = visit.letters[id] ?? {};

  return drafts.length + messages.length > 0
    ? writeHref(id, null, language)
    : hrefOf('messages', null);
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

/** The event's messages as they were left, with a blank one open where a reminder was asked for. Offline, Send is refused as the box draws it, and what is written stays. */
export function flowIn(visit: Visit, id: string, asked: string | null): Flow {
  const people = (guestsIn(visit, id) ?? []).map((guest) => personOf(visit, id, guest));
  const flow = startFlow({
    people: byName(people),
    added: people,
    saved: [],
    balance: BALANCE,
    ...visit.letters[id],
    refusals: visit.events[id]?.told.offlineAsOf == null ? 0 : Number.MAX_SAFE_INTEGER,
  });
  if (asked == null) return flow;
  const to: To =
    asked === NOT_REPLIED
      ? { kind: 'preset', preset: NOT_REPLIED }
      : { kind: 'chosen', ids: [asked] };

  return reduce(reduce(flow, { do: 'new' }), { do: 'write', part: { to } });
}
