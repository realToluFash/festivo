import type { Guest, GuestAnswer } from '@soirely/api-client';
import type { ReplyWord } from '@soirely/domain';

/** Invited as a household (sc-5223), set on the web: the reply is the household's. */
export function isHousehold(guest: Guest): boolean {
  return guest.invitedAsHousehold === true && guest.companions.length > 0;
}

/** The details show the household once it has replied (sc-164526); before that, companions as sc-3779 lists them. */
export function answeredAsHousehold(guest: Guest): boolean {
  return isHousehold(guest) && guest.walkIn !== true && guest.reply !== 'noReply';
}

/** The named guest's own state: Not coming only while the household is Coming without them. */
export function holderState(guest: Guest): ReplyWord {
  if (guest.reply === 'coming') return guest.coming === false ? 'notComing' : 'coming';
  return guest.reply;
}

export function householdRows(guest: Guest): { state: ReplyWord; holder: boolean }[] {
  return [
    { state: holderState(guest), holder: true },
    ...guest.companions.map((one) => ({ state: one.state as ReplyWord, holder: false })),
  ];
}

export function householdCount(guest: Guest): { coming: number; people: number } {
  const rows = householdRows(guest);

  return { coming: rows.filter((row) => row.state === 'coming').length, people: rows.length };
}

/** Record a reply's toggle for the named guest starts as they are, as each companion's does. */
export function holderStartsComing(guest: Guest): boolean {
  return guest.coming !== false;
}

/** Coming with nobody in the household ticked is refused before anything is sent. */
export function nobodyTicked(answer: GuestAnswer | null, holder: boolean, ticked: number): boolean {
  return answer === 'coming' && !holder && ticked === 0;
}

/** The Chief case (sc-5223): a household on Coming whose named guest is Not coming. */
export function comingWithout(guest: Guest): boolean {
  return guest.invitedAsHousehold === true && guest.reply === 'coming' && guest.coming === false;
}

/** Edit's Remove, refused where it would leave nobody on Coming in the Chief case; a place not yet saved counts as Coming. */
export function removeRefused(guest: Guest, after: readonly { id: string | null }[]): boolean {
  if (!comingWithout(guest)) return false;

  return !after.some(
    (place) =>
      place.id == null || guest.companions.find((one) => one.id === place.id)?.state === 'coming',
  );
}
