import type { SampleGuest } from './GuestsSample.ts';
import type { ReplyKind } from './GuestsWords.ts';

/** sc-5223's words, proposals for [en]. */
export const HW = {
  answeredAsHousehold: 'Answered as a household',
  household: 'Household',
  invitationHolder: 'Invitation holder',
  whoComing: 'Who’s coming',
  tickWhoIsComing: 'Tick who is coming, or choose Not coming.',
  ofComing: (coming: number, people: number) => `${coming} of ${people} coming`,
  whoComingLine: (coming: number, people: number) =>
    `${coming} of ${people} coming. Untick anyone who isn’t coming.`,
  holderLine: (word: string) => `${HW.invitationHolder} · ${word}`,
  comingWithout: (name: string) =>
    `${name}’s household is coming without them. Change the reply first.`,
} as const;

export type HouseholdAnswer = 'coming' | 'notcoming' | 'maybe';

export interface HouseholdRow {
  name: string;
  kind: ReplyKind;
  holder: boolean;
}

export function isHousehold(g: SampleGuest): boolean {
  return g.invitedAsHousehold === true && g.companions.length > 0;
}

/** The named guest's own state: Not coming only while the household is Coming and they marked it. */
export function ownState(g: SampleGuest): ReplyKind {
  if (g.kind === 'coming') return g.notComingByGuest === true ? 'notcoming' : 'coming';
  if (g.kind === 'walkin') return 'coming';
  return g.kind;
}

export function householdRows(g: SampleGuest): HouseholdRow[] {
  return [
    { name: g.name, kind: ownState(g), holder: true },
    ...g.companions.map((c) => ({ name: c.name, kind: c.kind, holder: false })),
  ];
}

export function householdCount(g: SampleGuest): { coming: number; people: number } {
  const rows = householdRows(g);
  return { coming: rows.filter((row) => row.kind === 'coming').length, people: rows.length };
}

/** Record a reply's ticks, the named guest first; a household not yet Coming starts each person at their last choice, else Coming. */
export function householdTicks(g: SampleGuest): boolean[] {
  const coming = g.kind === 'coming';
  return [
    coming ? g.notComingByGuest !== true : true,
    ...g.companions.map((c) => (coming ? c.kind !== 'notcoming' : c.chose !== 'notcoming')),
  ];
}

/** Coming with nobody ticked is refused, so the host never records a reply they didn't choose. */
export function recordRefusal(answer: HouseholdAnswer | null, ticks: readonly boolean[]) {
  return answer === 'coming' && ticks.every((on) => !on) ? HW.tickWhoIsComing : null;
}

/** The household as its reply leaves it: Coming takes each person by their tick; Not coming is everyone; Not sure yet holds the companions. */
export function asHouseholdReply(
  g: SampleGuest,
  answer: HouseholdAnswer,
  ticks: readonly boolean[] = [],
): SampleGuest {
  const tick = (at: number) => ticks[at] !== false;
  const { notComingByGuest: _, ...rest } = g;
  return {
    ...rest,
    ...(answer === 'coming' && !tick(0) ? { notComingByGuest: true } : {}),
    kind: answer,
    companions: g.companions.map((c, at) => {
      if (answer === 'coming') {
        const chose = tick(at + 1) ? ('coming' as const) : ('notcoming' as const);
        return { ...c, kind: chose, chose };
      }
      return { ...c, kind: answer === 'notcoming' ? 'notcoming' : 'held' };
    }),
  };
}

export function recordedHousehold(
  g: SampleGuest,
  answer: HouseholdAnswer,
  how: string,
  ticks: readonly boolean[],
  today: string,
): SampleGuest {
  return { ...asHouseholdReply(g, answer, ticks), when: today, recorded: { how, day: today } };
}

/** Edit's Remove, refused where the web refuses it: the named guest Not coming, the household Coming, and this the last person on Coming. */
export function removeRefusal(
  g: SampleGuest,
  kinds: readonly ReplyKind[],
  at: number,
): string | null {
  if (!isHousehold(g) || g.kind !== 'coming' || ownState(g) !== 'notcoming') return null;
  if (kinds[at] !== 'coming') return null;
  const others = kinds.filter((kind, index) => index !== at && kind === 'coming');
  return others.length === 0 ? HW.comingWithout(g.name) : null;
}
