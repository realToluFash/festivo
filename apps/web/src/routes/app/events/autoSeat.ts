import type { LeftOverReason, SeatProposal, SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { formatWallClock, listFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type WaitingParty, peopleIn, seatingName, waitingParties } from './seatingGuests.ts';

/** The tray's own line when nobody is left to seat, which describes the disabled Auto-seat button. */
export const TRAY_SAID = 'st-tray-said';

export function proposalOf(plan: SeatingPlan): SeatProposal | null {
  return plan.proposal ?? null;
}

export function proposedAt(plan: SeatingPlan, tableId: string, seat: number): SeatingGuest | null {
  const at = proposalOf(plan)
    ?.tables.find((one) => one.tableId === tableId)
    ?.seats.find((one) => one.seat === seat);

  return at == null ? null : (plan.guests.find((guest) => guest.id === at.guestId) ?? null);
}

/** A companion with no name of their own reads as their seated chair does, "Held for a companion", with the Proposed prefix. */
export function proposedChairWord(t: TFunction, proposed: SeatingGuest): string {
  const name = proposed.fullName?.trim() ?? '';

  return name === ''
    ? t('autoSeat.chairProposedHeld')
    : t('autoSeat.chairProposed', { name: proposed.fullName });
}

/** A table keeps its dashed amber edge while it still has someone proposed: accepting, discarding or seating them by hand takes it away. */
export function hasProposed(plan: SeatingPlan, tableId: string): boolean {
  return (proposalOf(plan)?.tables.find((one) => one.tableId === tableId)?.seats.length ?? 0) > 0;
}

export function proposedGuests(proposal: SeatProposal, tableIds?: readonly string[]): number {
  return proposal.tables
    .filter((one) => tableIds == null || tableIds.includes(one.tableId))
    .reduce((sum, one) => sum + one.seats.length, 0);
}

/** Each party with someone proposed at the table, in the order its chairs run. */
export function partiesAt(plan: SeatingPlan, tableId: string): WaitingParty[] {
  const seats = proposalOf(plan)?.tables.find((one) => one.tableId === tableId)?.seats ?? [];
  const parties = waitingParties(plan.guests);

  return [
    ...new Set(
      seats.flatMap(
        (one) =>
          parties.find((party) =>
            [party.lead, ...party.companions].some((guest) => guest.id === one.guestId),
          ) ?? [],
      ),
    ),
  ];
}

export function leftOverParties(
  plan: SeatingPlan,
): { party: WaitingParty; reason: LeftOverReason }[] {
  const parties = waitingParties(plan.guests);

  return (proposalOf(plan)?.leftOver ?? []).flatMap((one) => {
    const party = parties.find((each) => each.lead.id === one.guestId);

    return party == null ? [] : [{ party, reason: one.reason }];
  });
}

/** The parties the proposal holds, Proposed or Left over: the rest of Without a seat leaves them out. */
export function inProposal(plan: SeatingPlan): Set<string> {
  const proposal = proposalOf(plan);

  if (proposal == null) return new Set();
  return new Set([
    ...proposal.tables.flatMap((one) => partiesAt(plan, one.tableId).map((party) => party.lead.id)),
    ...leftOverParties(plan).map((one) => one.party.lead.id),
  ]);
}

export function byLine(t: TFunction, proposal: SeatProposal, locale: string): string {
  return t('autoSeat.proposedBy', {
    name: proposal.by,
    time: formatWallClock(proposal.at.slice(11, 16), locale),
  });
}

export function replacesLine(t: TFunction, proposal: SeatProposal, locale: string): string {
  return t('autoSeat.replaces', {
    name: proposal.by,
    time: formatWallClock(proposal.at.slice(11, 16), locale),
  });
}

export function reasonWords(t: TFunction, reason: LeftOverReason, party: WaitingParty): string {
  if (reason === 'together')
    return t('autoSeat.together', { count: peopleIn(party), name: seatingName(t, party.lead) });
  return t(`autoSeat.${reason}`);
}

export function changedWords(t: TFunction, names: readonly string[], locale: string): string {
  return t(names.length === 1 ? 'autoSeat.changed' : 'autoSeat.changedMany', {
    tables: listFormat(locale, { type: 'conjunction' }).format(names),
  });
}

export function readyWords(
  t: TFunction,
  proposed: { guests: number; tables: number; leftOver: number },
): string {
  if (proposed.guests === 0 && proposed.leftOver === 0) return t('seating.everyoneSeated');

  const ready =
    proposed.guests === 0
      ? t('autoSeat.nobodyPlaced')
      : t('autoSeat.ready', {
          guests: t('autoSeat.guests', { count: proposed.guests }),
          tables: t('autoSeat.atTables', { count: proposed.tables }),
        });

  return proposed.leftOver === 0
    ? ready
    : `${ready} ${t('autoSeat.readyLeft', { count: proposed.leftOver })}`;
}

export function seatedWords(t: TFunction, guests: number, tables: number): string {
  return t('autoSeat.seatedAt', {
    guests: t('autoSeat.guests', { count: guests }),
    tables: t('autoSeat.atTables', { count: tables }),
  });
}
