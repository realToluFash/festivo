import type { Answer, Guest, Reply, Values } from './guests.ts';

const NUMBER = new Intl.NumberFormat('en-US');

/** sc-5223's English, kept in the demo; every word is a proposal for [en], and the developer puts it in the four locales. */
export const HW = {
  invitedAsHousehold: 'Invited as a household',
  on: 'On',
  off: 'Off',
  switchHelp: 'They answer together, and the household can come even if the guest can’t.',
  comingWithout: (name: string) =>
    `${name}’s household is coming without them. Change the reply first.`,
  answeredAsHousehold: 'Answered as a household',
  household: 'Household',
  comingOf: (coming: number, people: number) =>
    `${NUMBER.format(coming)} of ${NUMBER.format(people)} coming`,
  invitationHolder: 'Invitation holder',
  holderLine: (word: string) => `Invitation holder · ${word}`,
  whoComing: 'Who’s coming',
  people: (people: number, coming: number) =>
    `${NUMBER.format(people)} people · ${NUMBER.format(coming)} coming. Untick anyone who isn’t coming. Places change with Edit.`,
  tickWhoComing: 'Tick who is coming, or choose Not coming.',
} as const;

export type Own = 'coming' | 'notComing';

export type HouseholdRefusal = 'household' | 'places' | `remove-${number}`;

type Places = Values['companions'];

export function isHousehold(guest: Guest): boolean {
  return guest.invitedAsHousehold === true;
}

/** The Chief case: the named guest is Not coming and their household's reply is Coming. */
export function comingWithout(guest: Guest): boolean {
  return isHousehold(guest) && guest.reply === 'coming' && guest.notComingByGuest === true;
}

/** sc-3779's mark on the named guest's own row: set only while the household is Coming, and gone otherwise. */
export function withMark(guest: Guest, mark: boolean): Guest {
  const { notComingByGuest: _, ...rest } = guest;

  return mark ? { ...rest, notComingByGuest: true } : rest;
}

/** The named guest's own state: Not coming when marked while the household is Coming, the household's reply otherwise; null for any other guest. */
export function ownStateOf(guest: Guest): Reply | null {
  if (!isHousehold(guest)) return null;
  if (guest.reply === 'coming') return guest.notComingByGuest === true ? 'notComing' : 'coming';

  return guest.reply;
}

export function answeredAsHousehold(guest: Guest): boolean {
  return (
    isHousehold(guest) &&
    (guest.reply === 'coming' || guest.reply === 'notComing' || guest.reply === 'notSure')
  );
}

export function householdCount(guest: Guest): { coming: number; people: number } {
  const own = ownStateOf(guest) === 'coming' ? 1 : 0;

  return {
    coming: own + guest.companions.filter((one) => one.reply === 'coming').length,
    people: 1 + guest.companions.length,
  };
}

export function householdReplyOf(ownComing: boolean, companionsComing: number): Own {
  return ownComing || companionsComing > 0 ? 'coming' : 'notComing';
}

export function settledPlaces(values: Values): Values {
  return values.companions.length === 0 && values.household
    ? { ...values, household: false }
    : values;
}

/** A change on the guest form that would leave the Chief case untrue: the switch off, no places, or no place left on Coming. Every other change works as sc-3779 says. */
export function householdRefused(
  guest: Guest,
  next: { household: boolean; companions: Places },
): boolean {
  if (!comingWithout(guest)) return false;
  if (!next.household || next.companions.length === 0) return true;

  return !next.companions.some(
    (place) => guest.companions.find((one) => one.id === place.id)?.reply === 'coming',
  );
}

/** Saving the switch keeps the reply. On: Coming makes the named guest Coming, Not coming makes everyone Not coming. Off: the named guest's mark goes, and companions read as sc-3779 says, Held unless the reply is Coming. */
export function withHousehold(guest: Guest, on: boolean): Guest {
  if (on === isHousehold(guest)) return guest;
  const unmarked = withMark(guest, false);

  if (on)
    return {
      ...unmarked,
      invitedAsHousehold: true,
      companions:
        guest.reply === 'notComing'
          ? guest.companions.map((one) => ({ ...one, reply: 'notComing' as const }))
          : guest.companions,
    };

  return {
    ...unmarked,
    invitedAsHousehold: false,
    companions:
      guest.reply === 'notComing'
        ? guest.companions.map((one) => ({ ...one, reply: 'held' as const }))
        : guest.companions,
  };
}

export function holderTicked(guest: Guest): boolean {
  return isHousehold(guest) && guest.notComingByGuest !== true;
}

export function recordRefused(
  guest: Guest,
  answer: Answer | null,
  ticked: ReadonlySet<string>,
): boolean {
  return isHousehold(guest) && answer === 'coming' && ticked.size === 0;
}

/** Coming with the named guest unticked marks them Not coming; every other answer leaves no mark. */
export function notComingRecorded(
  guest: Guest,
  answer: Answer,
  ticked: ReadonlySet<string>,
): boolean {
  return isHousehold(guest) && answer === 'coming' && !ticked.has(guest.id);
}
