import type {
  Guest,
  GuestInvitationHow,
  MarkedTogether,
  MovedTogether,
  RemovedTogether,
  StayedGuest,
} from '@soirely/api-client';
import { type ListView, type ViewRow, listFormat, shownReply, staysBecause } from '@soirely/domain';
import { type TFunction } from 'i18next';

import { currentLocale } from '../../../i18n/index.ts';

function rowsOf(view: ListView): ViewRow[] {
  return view.kind === 'groups' ? view.groups.flatMap((group) => group.rows) : view.rows;
}

/** The guests the list shows as their own rows: the ones a box selects. A companion follows their guest, so their row has none. */
export function shownGuests(view: ListView): string[] {
  return rowsOf(view)
    .filter((row) => row.person.companion == null)
    .map((row) => row.person.guest.id);
}

/** Rows shown, none of them a guest's, as on the Held tab: the note says where companions are selected. */
export function onlyCompanions(view: ListView): boolean {
  const rows = rowsOf(view);

  return rows.length > 0 && rows.every((row) => row.person.companion != null);
}

function chosen(guests: readonly Guest[], selected: ReadonlySet<string>): Guest[] {
  return guests.filter((one) => selected.has(one.id));
}

export function companionsWith(guests: readonly Guest[], selected: ReadonlySet<string>): number {
  return chosen(guests, selected).reduce((sum, one) => sum + one.companions.length, 0);
}

export interface RemoveQuestion {
  goes: number;
  companions: number;
  replied: number;
  /** Selected guests an arrival keeps on the list, theirs or a companion's (sc-1454): named, and not counted in {n}. */
  stays: StayedGuest[];
}

function stayed(guest: Guest): StayedGuest | null {
  const why = staysBecause(guest);

  return why == null ? null : { id: guest.id, fullName: guest.fullName, why };
}

export function staysInRowOrder(stays: StayedGuest[], rowIds: readonly string[]): StayedGuest[] {
  if (stays.length < 2) return stays;
  const positions = new Map(rowIds.map((id, index) => [id, index]));
  const position = (id: string) => positions.get(id) ?? rowIds.length;

  return [...stays].sort((a, b) => position(a.id) - position(b.id));
}

/** {n} counts only the guests it will remove; who has arrived, or whose companion has, is named and stays (sc-1454). */
export function removeQuestion(
  guests: readonly Guest[],
  selected: ReadonlySet<string>,
  rowIds: readonly string[],
): RemoveQuestion {
  const picked = chosen(guests, selected);
  const goes = picked.filter((one) => stayed(one) == null);

  return {
    goes: goes.length,
    companions: goes.reduce((sum, one) => sum + one.companions.length, 0),
    replied: goes.filter((one) => one.reply !== 'noReply').length,
    stays: staysInRowOrder(
      picked.map(stayed).filter((one) => one != null),
      rowIds,
    ),
  };
}

/** When every guest asked for stays, nothing is asked or sent: the line names them (sc-1454). */
export function nothingRemoved(stays: StayedGuest[]): RemovedTogether {
  return { removal: null, guests: 0, companions: 0, gone: 0, stayed: stays };
}

export function stayLine(t: TFunction, one: StayedGuest): string {
  return t(one.why === 'arrived' ? 'guestSelect.staysArrived' : 'guestSelect.staysCompanion', {
    name: one.fullName ?? '',
  });
}

function notChanged(t: TFunction, stays: readonly StayedGuest[]): string[] {
  if (stays.length === 0) return [];

  return [
    t('guestSelect.notChanged', {
      count: stays.length,
      reasons: listFormat(currentLocale(), { type: 'conjunction' }).format(
        stays.map((one) =>
          t(one.why === 'arrived' ? 'guestSelect.hasArrived' : 'guestSelect.companionHasArrived', {
            name: one.fullName ?? '',
          }),
        ),
      ),
    }),
  ];
}

/** sc-46880 (Decided, 14 Nov): the dialog names at most five already invited, then "and {r} more". */
export const NAMED_MOST = 5;

export interface MarkQuestion {
  marks: number;
  already: string[];
}

/** What pressing Mark as invited asks: only guests Not yet invited are counted, and the already invited are named. */
export function markQuestion(
  guests: readonly Guest[],
  selected: ReadonlySet<string>,
): MarkQuestion {
  const picked = chosen(guests, selected);
  const already = picked.filter((one) => shownReply(one) !== 'notYetInvited');

  return { marks: picked.length - already.length, already: already.map((one) => one.fullName) };
}

export function alreadyLine(t: TFunction, already: readonly string[]): string {
  const more = already.length - NAMED_MOST;
  const names = [
    ...already.slice(0, NAMED_MOST),
    ...(more > 0 ? [t('guestSelect.more', { count: more })] : []),
  ];

  return t('guestSelect.alreadyNamed', {
    count: already.length,
    names: listFormat(currentLocale(), { type: 'conjunction' }).format(names),
  });
}

/** Who the bar's Send invitations holds of a selection (sc-166734): every selected guest but a walk-in, whom Not yet invited never counts; companions follow their guest. */
export function inviteesOf(guests: readonly Guest[], selected: ReadonlySet<string>): string[] {
  return chosen(guests, selected)
    .filter((one) => shownReply(one) !== 'walkIn')
    .map((one) => one.id);
}

export interface Reminder {
  /** The selected guests Hasn't replied matches (sc-3957): invited, with no reply. */
  chosen: string[];
  /** Coming, Not sure yet or Not coming. */
  replied: number;
  /** Not yet invited, or a walk-in. */
  notInvited: number;
}

/** Who Send reminder reminds of a selection (sc-3981); companions follow their guest and are never counted. */
export function reminderOf(guests: readonly Guest[], selected: ReadonlySet<string>): Reminder {
  const reminder: Reminder = { chosen: [], replied: 0, notInvited: 0 };

  for (const one of chosen(guests, selected)) {
    const reply = shownReply(one);

    if (reply === 'noReply') reminder.chosen.push(one.id);
    else if (reply === 'notYetInvited' || reply === 'walkIn') reminder.notInvited += 1;
    else reminder.replied += 1;
  }

  return reminder;
}

export type Action =
  | { kind: 'mark'; how: GuestInvitationHow; ids: readonly string[] }
  | { kind: 'move'; to: { id: string } | { name: string } }
  | { kind: 'remove' };

export type Line =
  | { kind: 'marked'; marked: MarkedTogether; how: GuestInvitationHow }
  | { kind: 'nothing'; already: number; gone: number }
  | { kind: 'notLive' }
  | { kind: 'moved'; moved: MovedTogether }
  | { kind: 'removed'; removed: RemovedTogether }
  | { kind: 'undone'; guests: number }
  /** Every selected guest left out, so Send reminder opened nothing (sc-3981); the selection stays. */
  | { kind: 'nobody'; replied: number; notInvited: number }
  | { kind: 'failed'; action: Action };

function counted(
  t: TFunction,
  guests: number,
  companions: number,
): { count: number; guests: string; companions: string } {
  return {
    count: guests,
    guests: t('guestSelect.guests', { count: guests }),
    companions: t('guestSelect.companions', { count: companions }),
  };
}

/** The one line an action ends in: every guest it did not change is counted, with why. */
export function lineWords(t: TFunction, line: Line): string[] {
  switch (line.kind) {
    case 'marked': {
      const { marked, already, gone } = line.marked;

      return [
        t('guestSelect.marked', { count: marked, how: t(`guestList.howMid.${line.how}`) }),
        ...(already > 0 ? [t('guestSelect.keptAsRecorded', { count: already })] : []),
        ...(gone > 0 ? [t('guestSelect.removedMeanwhile', { count: gone })] : []),
      ];
    }
    case 'nothing':
      return [
        ...(line.already > 0 || line.gone === 0
          ? [t('guestSelect.nothingToMark', { count: line.already })]
          : []),
        ...(line.gone > 0 ? [t('guestSelect.removedMeanwhile', { count: line.gone })] : []),
      ];
    case 'notLive':
      return [t('guestSelect.notLive')];
    case 'moved': {
      const { moved, already, gone, group } = line.moved;

      return [
        ...(moved > 0 ? [t('guestSelect.moved', { count: moved, group: group.name })] : []),
        ...(already > 0 ? [t('guestSelect.alreadyIn', { count: already, group: group.name })] : []),
        ...(gone > 0 ? [t('guestSelect.removedMeanwhile', { count: gone })] : []),
      ];
    }
    case 'removed': {
      const { guests, companions, gone, removal, stayed: stays } = line.removed;
      const words = counted(t, guests, companions);

      if (removal == null)
        return [
          t('guestSelect.nothingRemoved'),
          ...stays.map((one) => stayLine(t, one)),
          ...(gone > 0 ? [t('guestSelect.removedMeanwhile', { count: gone })] : []),
        ];

      return [
        t(companions === 0 ? 'guestSelect.removed' : 'guestSelect.removedWith', words),
        ...notChanged(t, stays),
        ...(gone > 0 ? [t('guestSelect.removedMeanwhile', { count: gone })] : []),
        t('guestSelect.undoNote'),
      ];
    }
    case 'undone':
      return [t('guestSelect.undone', { count: line.guests })];
    case 'nobody':
      return [
        t('guestSelect.nobodyToRemind'),
        ...(line.replied > 0 ? [t('guestSelect.selectedReplied', { count: line.replied })] : []),
        ...(line.notInvited > 0
          ? [t('guestSelect.selectedNotInvited', { count: line.notInvited })]
          : []),
      ];
    case 'failed':
      return [t('guestSelect.failed')];
  }
}

export function removeTitle(t: TFunction, asked: RemoveQuestion): string {
  const words = counted(t, asked.goes, asked.companions);

  return t(
    asked.companions === 0 ? 'guestSelect.removeTitle' : 'guestSelect.removeTitleWith',
    words,
  );
}
