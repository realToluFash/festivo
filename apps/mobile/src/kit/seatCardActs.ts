import {
  ApiError,
  type AssistantSeatsTable,
  type ProposalAccepted,
  type Seating,
  type SeatingMove,
  type SeatingMoved,
  type SeatingPlan,
} from '@soirely/api-client';
import {
  type SeatCard,
  acceptableSeatRows,
  acceptedTables,
  clearedSeatRows,
  discardedSeatRow,
  pendingSeatRows,
  seatCardHandled,
  seatChangedLine,
  settledSeatRows,
  undoneSeatRows,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { undoRefusal } from './seatingActs.ts';

export type SeatDone = {
  moves: SeatingMove[];
  tables: string[];
} & ({ words: string } | { tableName: string | null; refusedNames: string[] });

export function seatReceiptWords(t: TFunction, locale: string, receipt: SeatDone): string {
  if ('words' in receipt) return receipt.words;

  const count = receipt.moves.length;
  const accepted =
    receipt.tableName == null
      ? t('seatAssist.seatedAll', {
          guests: t('seatAssist.guests', { count }),
          tables: t('seatAssist.tables', { count: receipt.tables.length }),
        })
      : t('seatAssist.seatedAt', { count, table: receipt.tableName });

  return receipt.refusedNames.length === 0
    ? accepted
    : [accepted, seatChangedLine(t, locale, receipt.refusedNames)].join(' ');
}

/** sc-3993's card as the app keeps it in the conversation, with the message after its last Accept. */
export interface HeldSeatCard extends SeatCard {
  done?: SeatDone | null;
}

export interface SeatCardActs {
  accept: (tableId: string | null) => void;
  discard: (tableId: string | null) => void;
  undo: () => void;
}

export interface SeatCardSaves {
  acceptAssistantSeats: (
    eventId: string,
    callId: string,
    tables: readonly AssistantSeatsTable[],
  ) => Promise<ProposalAccepted>;
  undoSeating: (eventId: string, moves: SeatingMove[]) => Promise<SeatingMoved>;
}

/** What the app's seat card does, apart from React: offline, or with a save still out, its buttons do nothing (sc-147449). */
export function seatCardActs(
  shown: HeldSeatCard,
  on: {
    eventId: string;
    off: boolean;
    busy: { current: boolean };
    t: TFunction;
    locale: string;
    saves: SeatCardSaves;
    planNow: () => SeatingPlan | null;
    update: (callId: string, change: (now: HeldSeatCard) => HeldSeatCard) => void;
    adopt: (seating: Seating) => void;
    readOut: (words: string) => void;
  },
): SeatCardActs {
  const { t, locale, busy } = on;
  const tableName = (tableId: string, fallback: string) =>
    on.planNow()?.tables.find((one) => one.id === tableId)?.name ?? fallback;

  return {
    accept: (tableId) => {
      if (on.off || busy.current) return;
      const rows = acceptableSeatRows(shown, on.planNow(), tableId == null ? null : [tableId]);
      if (rows.length === 0) return;
      const names = (ids: readonly string[]) =>
        ids.map((id) => tableName(id, rows.find((row) => row.tableId === id)?.name ?? ''));
      const settle = (
        accepted: readonly string[],
        refused: readonly string[],
        done: SeatDone | null,
      ) =>
        on.update(shown.callId, (now) => ({
          ...settledSeatRows(now, rows, accepted, refused),
          done,
        }));

      busy.current = true;
      on.saves
        .acceptAssistantSeats(on.eventId, shown.callId, acceptedTables(rows))
        .then(
          (done) => {
            on.adopt(done.seating);
            const refusedNames = names(done.refused);
            if (done.accepted.length === 0) {
              settle([], done.refused, shown.done ?? null);
              on.readOut(refusedNames.length > 0 ? seatChangedLine(t, locale, refusedNames) : '');
              return;
            }
            const receipt: SeatDone = {
              tableName:
                tableId != null && done.accepted.length === 1 && refusedNames.length === 0
                  ? (names(done.accepted)[0] ?? '')
                  : null,
              refusedNames,
              moves: done.moves,
              tables: done.accepted,
            };
            settle(done.accepted, done.refused, receipt);
            on.readOut(seatReceiptWords(t, locale, receipt));
          },
          (error: unknown) => {
            if (error instanceof ApiError && error.is('seating_proposal_changed')) {
              const ids = rows.map((row) => row.tableId);
              settle([], ids, shown.done ?? null);
              on.readOut(seatChangedLine(t, locale, names(ids)));
            } else on.readOut(t('seating.notSaved'));
          },
        )
        .finally(() => {
          busy.current = false;
        });
    },
    discard: (tableId) => {
      if (on.off) return;
      const open = pendingSeatRows(shown, on.planNow());
      if (tableId != null) {
        const row = open.find((one) => one.tableId === tableId);
        if (row == null) return;
        const words = t('seatAssist.discardedRow', {
          table: tableName(row.tableId, row.name),
          count: row.people,
        });
        on.update(shown.callId, (now) => discardedSeatRow(now, row));
        on.readOut(words);
        return;
      }
      const words = t(
        seatCardHandled(shown) ? 'seatAssist.discardedRest' : 'seatAssist.discardedCard',
        { count: open.reduce((sum, row) => sum + row.people, 0) },
      );
      on.update(shown.callId, (now) => clearedSeatRows(now, open, words));
      on.readOut(words);
    },
    undo: () => {
      const done = shown.done;
      if (on.off || busy.current || done == null) return;
      busy.current = true;
      on.saves
        .undoSeating(on.eventId, done.moves)
        .then(
          (moved) => {
            on.adopt(moved.seating);
            on.update(shown.callId, (now) => ({
              ...undoneSeatRows(now, done.tables),
              done: null,
            }));
            on.readOut(t('seating.undone'));
          },
          (error: unknown) => on.readOut(t(undoRefusal(error))),
        )
        .finally(() => {
          busy.current = false;
        });
    },
  };
}
