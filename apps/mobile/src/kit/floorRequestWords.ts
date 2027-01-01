import {
  type DishOption,
  type FloorRead,
  type FloorTable,
  type Freshness,
  type GuestRequestRead,
  type PlateNamed,
  type SeatPlateOptions,
  type RequestForm,
  formatTimeOfDay,
  listFormat,
  openRequestsAt,
  openSlotsAt,
  ownerLine,
  type RequestAction,
  requestActions,
  routeLine,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

/** A section by name, No section for a table on none or a section with no name: Service's whole room and Floor's open table read the same (sc-114607). */
export function sectionName(t: TFunction, section: { name: string } | null): string {
  return section == null || section.name === '' ? t('service.room.noSection') : section.name;
}

/** The open table's line under its name: covers, then its section. */
export function headerWords(t: TFunction, table: FloorTable): string {
  return t('service.floor.header', {
    covers: t('service.floor.covers', { count: table.covers }),
    section: sectionName(t, table.section),
  });
}

/** People by name as the short unit list in the shown language: "Ada, Bisi" in English as the demos have it, "Ada y Bisi" in Spanish. */
export function peopleOf(people: readonly { name: string }[], locale: string): string {
  return listFormat(locale, { type: 'unit', style: 'short' }).format(people.map((one) => one.name));
}

/** An item holding a guest by its name, Chef's choice for one with none, or its key when the course no longer lists it. */
export function heldItem(
  t: TFunction,
  item: { name: string | null } | undefined,
  key: string,
): string {
  return item == null ? key : (item.name ?? t('service.floor.chefsChoice'));
}

/** The open table's foot: its section and who is on it, or Nobody on it. Floor and Service's room read the same. */
export function onItWords(t: TFunction, table: FloorTable, locale: string): string {
  const section = sectionName(t, table.section);

  return table.people.length === 0
    ? t('service.floor.onItNobody', { section })
    : t('service.floor.onIt', { section, people: peopleOf(table.people, locale) });
}

/** Add request's line saying where it goes: the section's people as a list in the shown language, you by the word for you; with nobody leading the floor, who has it instead of a name (sc-114607). */
export function routeWords(
  t: TFunction,
  read: FloorRead,
  table: FloorTable,
  form: RequestForm,
  locale: string,
): string {
  const route = routeLine(read, table, form.kind);
  if (route.kind === 'section')
    return t('service.floor.requests.toSection', {
      section: route.section,
      people: listFormat(locale, { type: 'conjunction' }).format(
        route.people.map((one) => (one.you ? t('service.floor.requests.youInRoute') : one.name)),
      ),
    });
  if (route.lead == null) {
    if (route.kind === 'moment') return t('service.floor.requests.toManagers');

    return route.section == null
      ? t('service.floor.requests.toFirstOnFloor')
      : t('service.floor.requests.toFirstOnSection', { section: route.section });
  }
  if (route.kind === 'moment' || route.section == null)
    return t('service.floor.requests.toLeadOnly', { lead: route.lead });

  return t('service.floor.requests.toLead', { lead: route.lead, section: route.section });
}

/** The line a request's owner reads as: nobody, you, somebody, or the lead's for a moment, whoever manages service's while nobody leads; "as of" when the device has no connection (sc-4028). */
export function ownerWords(
  t: TFunction,
  request: GuestRequestRead,
  read: FloorRead,
  freshness: Freshness,
  now: Date,
  locale: string,
): string {
  const owner = ownerLine(request, read, freshness, now);
  const line =
    owner.kind === 'lead'
      ? owner.lead == null
        ? t('service.floor.requests.withManagers', { minutes: owner.minutes })
        : t('service.floor.requests.lead', { lead: owner.lead, minutes: owner.minutes })
      : t(`service.floor.requests.${owner.kind}`, {
          name: owner.kind === 'other' ? owner.name : '',
          minutes: owner.minutes,
        });

  return freshness.state === 'noConnection' && freshness.asOf != null
    ? t('service.floor.requests.asOf', {
        line,
        time: formatTimeOfDay(freshness.asOf, locale),
      })
    : line;
}

/** Why a card's take, Done or decline did not go through; stage and flag are Change a plate's Done (sc-105404). */
export type RequestLine =
  'offline' | 'notTaken' | 'takeClosed' | 'failed' | 'notClosed' | 'closeFailed' | 'stage' | 'flag';

function saysClosedFirst(line: RequestLine | undefined): line is 'notClosed' | 'takeClosed' {
  return line === 'notClosed' || line === 'takeClosed';
}

/** The lines a table keeps once the person leaves it: a request somebody else closed first shows only under Closed at this table on the way back (sc-105569). */
export function withoutClosedFirst(
  lines: Record<string, RequestLine>,
): Record<string, RequestLine> {
  const kept = Object.entries(lines).filter(([, line]) => !saysClosedFirst(line));

  return kept.length === Object.keys(lines).length ? lines : Object.fromEntries(kept);
}

/** A card's buttons: a Done refused as stage or flag leaves Decline only, as a plate read blocked does, on the panel and on Floor (sc-4026). */
export function cardActions(
  request: GuestRequestRead,
  line: RequestLine | undefined,
): RequestAction[] {
  return requestActions(request, line === 'stage' || line === 'flag' ? line : null);
}

/** A refused take or close that keeps its card and line: one somebody else closed first. A 409 on a request this person had already closed is their own earlier press landing late (sc-105569). */
export function closedFirstByOther(
  request: GuestRequestRead,
  line: RequestLine | undefined,
): boolean {
  return saysClosedFirst(line) && request.closed?.by?.you !== true;
}

/** The table's open list as its cards show it: a refused close of your own request leaves it, one somebody else closed first keeps its slot (sc-105569). */
export function shownOpenAt(
  read: FloorRead,
  tableKey: string,
  lines: Readonly<Record<string, RequestLine>>,
): GuestRequestRead[] {
  return openSlotsAt(read, tableKey, (one) => closedFirstByOther(one, lines[one.id]));
}

/** The open requests a panel lists: Floor keeps one somebody else closed first in its slot (sc-105569); Service's panel lists it only under Closed at this table, with why (sc-4026). */
export function shownOpenOn(
  read: FloorRead,
  tableKey: string,
  lines: Readonly<Record<string, RequestLine>>,
  service: boolean,
): GuestRequestRead[] {
  return service ? openRequestsAt(read, tableKey) : shownOpenAt(read, tableKey, lines);
}

/** The card's refusal line, or none while a refused take or close still waits for the re-read that names who has it or who closed it. A failed take's line shows only while the request is still nobody's: a take that landed after the wait, or somebody else's, shows in the owner line instead. A plate the read says is blocked keeps its stage or flag line after the refused Done's own line is gone. */
export function refusalWords(
  t: TFunction,
  request: GuestRequestRead,
  shown: RequestLine | undefined,
  locale: string,
): string | null {
  const line = shown ?? request.plate?.blocked ?? undefined;
  if (line === 'offline') return t('service.floor.requests.offlineTake');
  if (line === 'failed')
    return request.takenBy == null ? t('service.floor.requests.takeFailed') : null;
  if (line === 'closeFailed') return t('service.floor.requests.closeFailed');
  if ((line === 'stage' || line === 'flag') && request.plate != null)
    return line === 'stage'
      ? t('service.floor.requests.plate.stageRefused', {
          seat: request.seat ?? '',
          course: request.plate.course.name,
        })
      : t('service.floor.requests.plate.flagRefused', {
          seat: request.seat ?? '',
          dish: plateName(t, request.plate.next),
        });
  if (saysClosedFirst(line))
    return request.closed == null || !closedFirstByOther(request, line)
      ? null
      : t(`service.floor.requests.${line === 'takeClosed' ? 'notTakenClosed' : 'notClosed'}`, {
          name: request.closed.by?.name ?? t('service.unnamed'),
          time: formatTimeOfDay(request.closed.at, locale),
        });
  if (line !== 'notTaken' || request.takenBy == null || request.takenAt == null) return null;

  return t('service.floor.requests.notTaken', {
    name: request.takenBy.name,
    time: formatTimeOfDay(request.takenAt, locale),
  });
}

/** A line under Closed at this table: Done or Declined, who closed it and when. */
export function closedWords(t: TFunction, request: GuestRequestRead, locale: string): string {
  if (request.closed == null) return '';

  return t('service.floor.requests.closedLine', {
    outcome: t(`service.floor.requests.outcomes.${request.closed.outcome}`),
    name: request.closed.by?.name ?? t('service.unnamed'),
    time: formatTimeOfDay(request.closed.at, locale),
  });
}

export function plateName(t: TFunction, named: PlateNamed): string {
  return named.variant == null
    ? named.name
    : t('service.floor.requests.plate.variant', { dish: named.name, variant: named.variant });
}

function whoAt(t: TFunction, seat: SeatPlateOptions): string {
  return seat.name ?? t('service.floor.requests.plate.seatWho', { seat: seat.seat });
}

/** Why a seat can't be chosen for Change a plate: every course there has left To serve. */
export function seatWhyWords(t: TFunction, seat: SeatPlateOptions, locale: string): string | null {
  if (seat.courses.some((course) => course.changeable)) return null;

  return t('service.floor.requests.plate.seatWhy', {
    seat: seat.seat,
    courses: listFormat(locale, { type: 'unit' }).format(
      seat.courses.map((course) =>
        t('service.floor.requests.plate.courseIs', {
          course: course.name,
          stage: t(`service.stage.${course.stage ?? 'served'}`),
        }),
      ),
    ),
  });
}

export function otherAllergyWords(t: TFunction, seat: SeatPlateOptions): string | null {
  if (seat.flags.allergenOther == null) return null;

  return t('service.floor.requests.plate.otherAllergy', {
    who: whoAt(t, seat),
    what: seat.flags.allergenOther,
  });
}

export function refusedWords(
  t: TFunction,
  seat: SeatPlateOptions,
  dish: DishOption,
): string | null {
  if (dish.refused == null) return null;
  if (dish.refused.why === 'notStated')
    return t('service.floor.requests.plate.notForNotStated', { who: whoAt(t, seat) });

  return t('service.floor.requests.plate.notFor', {
    who: whoAt(t, seat),
    flag: t(`guestNeeds.allergyName.${dish.refused.flag}`),
  });
}

/** A dish card's lines under its name: what it contains, what it suits, and each choice the chef makes. */
export function dishLines(t: TFunction, dish: DishOption, locale: string): string[] {
  const list = (words: string[]) => listFormat(locale, { type: 'unit' }).format(words);
  const contains =
    dish.contains == null
      ? t('service.floor.requests.plate.notStated')
      : dish.contains.length === 0
        ? t('service.floor.requests.plate.containsNone')
        : t('service.floor.requests.plate.contains', {
            allergens: list(dish.contains.map((code) => t(`guestNeeds.allergen.${code}`))),
          });

  return [
    contains,
    ...(dish.suitable.length === 0
      ? []
      : [
          t('service.floor.requests.plate.suitable', {
            diets: list(dish.suitable.map((code) => t(`guestNeeds.dietName.${code}`))),
          }),
        ]),
    ...dish.choices.map((choice) => t('service.floor.requests.plate.chefsChoice', { choice })),
  ];
}
