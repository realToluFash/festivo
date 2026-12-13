import {
  type AssistantAnswer,
  type AssistantTools,
  ApiError,
  type Seating,
  type SeatingMove,
  type SeatingPlan,
} from '@soirely/api-client';
import {
  type SeatCard,
  type SeatChip,
  type SeatOffer,
  SEATS_TOOL,
  acceptedTables,
  autoProposalOn,
  pendingSeatRows,
  seatCardOf,
  seatChangedLine,
  seatChipWords,
  seatChipsOf,
  seatGroupChip,
  seatOfferOf,
  settledSeatOutcome,
  unseatedComing,
  withSeatRows,
} from '@soirely/domain';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { talks } from '../../kit/assistantStore.ts';
import { backOnDate } from '../../kit/runningOrderDraft.ts';
import { keptPlan } from '../../kit/seatingKept.ts';
import { undoRefusal } from '../../kit/seatingActs.ts';
import { readOut } from '../ReadOut.tsx';
import { costWords } from './draftWords.ts';
import type { Conversation } from './EventAssistant.tsx';
import type { QuestionsOnlyState } from './QuestionsOnly.tsx';
import { shareSeatCard, sharedSeatsNow, useSeatProposalShared } from './seatProposalStore.ts';

export const SEATING_CONTEXT = 'seating';

/** The message after Accept or Accept all, under the card with Undo, so Undo is off offline as the card's buttons are and never times out. */
export interface SeatDone {
  words: string;
  moves: SeatingMove[];
  tables: string[];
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

export interface SeatingChip {
  chip: SeatChip;
  words: string;
}

/** Seating's part of the assistant (sc-147449), for a person who holds seating.manage. */
export interface SeatingAssist {
  offer: SeatOffer;
  /** Only while the conversation is empty and the offer is the chips. */
  chips: readonly SeatingChip[];
  cost: string | null;
  plan: SeatingPlan | null;
  /** Offline, by the assistant's own reckoning or Seating's: the card's buttons are disabled. */
  off: boolean;
  acts: (card: HeldSeatCard) => SeatCardActs;
}

/** What the seat card does wherever the conversation opens, and what Seating's area offers before it is asked. */
export interface SeatProposal {
  assist: SeatingAssist | null;
  acts: (card: HeldSeatCard) => SeatCardActs;
  plan: SeatingPlan | null;
  off: boolean;
  /** The guests in the pending rows, while their chairs are drawn: the bar's count. */
  people: number;
  questionsOnly: QuestionsOnlyState | null;
  /** The card a `propose_seats` call lands as, or null for any other call. */
  follow: (
    answer: AssistantAnswer,
    call: NonNullable<AssistantAnswer['toolCall']>,
    sessionId: string,
  ) => Promise<{ seats: HeldSeatCard }> | null;
  toolsAgain: () => void;
}

interface TurnWithSeats {
  seats?: HeldSeatCard;
}

export function latestSeatCard(turns: readonly TurnWithSeats[]): HeldSeatCard | null {
  return [...turns].reverse().find((turn) => turn.seats != null)?.seats ?? null;
}

export function useSeatProposal({
  on,
  eventId,
  conversationKey,
  turns,
  online,
  inSeating,
  manage,
  empty,
  billing,
}: {
  on: boolean;
  eventId: string;
  conversationKey: string;
  turns: readonly TurnWithSeats[];
  online: boolean;
  inSeating: boolean;
  manage: boolean;
  empty: boolean;
  billing: boolean;
}): SeatProposal {
  const { t } = useTranslation();
  const locale = dateLocale();
  const lent = useSeatProposalShared(eventId).seating;
  const [read, setRead] = useState<{ eventId: string; plan: SeatingPlan | null } | null>(null);
  const [tools, setTools] = useState<AssistantTools | null>(null);
  const [again, setAgain] = useState(0);
  const card = latestSeatCard(turns);
  const readPlan = read?.eventId === eventId ? read.plan : null;
  const plan = lent?.plan ?? readPlan ?? keptPlan(eventId)?.seating.plan ?? null;
  const off = !online || lent?.offline === true;
  const busy = useRef(false);
  const recording = useRef<string | null>(null);
  const waiting = plan == null ? null : unseatedComing(plan.guests).length > 0;
  const autoOn = autoProposalOn(plan);
  const offers = on && inSeating && manage;

  useEffect(() => {
    if (!offers) return undefined;
    let current = true;
    api.assistantTools(eventId, SEATING_CONTEXT).then(
      (now) => {
        if (current) setTools(now);
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [offers, eventId, again, waiting, autoOn]);

  const opens = on && card != null && lent == null && readPlan == null;
  useEffect(() => {
    if (!opens) return undefined;
    let current = true;
    api.seating(eventId).then(
      (seating) => {
        if (current) setRead({ eventId, plan: seating.plan });
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [opens, eventId]);

  useEffect(() => {
    shareSeatCard(eventId, on ? card : null);
  }, [eventId, on, card]);
  useEffect(() => () => shareSeatCard(eventId, null), [eventId]);

  const update = useCallback(
    (callId: string, change: (now: HeldSeatCard) => HeldSeatCard) =>
      talks.update(conversationKey, (now: Conversation) => ({
        ...now,
        turns: now.turns.map((turn) =>
          turn.seats?.callId === callId ? { ...turn, seats: change(turn.seats) } : turn,
        ),
      })),
    [conversationKey],
  );

  const planNow = (): SeatingPlan | null =>
    sharedSeatsNow(eventId).seating?.plan ?? readPlan ?? keptPlan(eventId)?.seating.plan ?? null;

  const adopt = (seating: Seating) => {
    setRead({ eventId, plan: seating.plan });
    sharedSeatsNow(eventId).seating?.adopt(seating);
  };

  const ended =
    on && card != null && !card.ended && autoOn && pendingSeatRows(card, plan).length > 0;
  useEffect(() => {
    if (!ended || card == null) return;
    update(card.callId, (now) => ({ ...now, ended: true }));
    readOut(t('seatAssist.autoEnded'));
  }, [ended, card, update, t]);

  const outcome = card == null ? null : settledSeatOutcome(card, plan);
  const record = useEffectEvent((settled: HeldSeatCard, now: NonNullable<typeof outcome>) => {
    const at = `${settled.callId}:${now}`;
    if (recording.current === at) return;
    recording.current = at;
    api.recordProposalOutcome(settled.interactionId, now).then(
      () => update(settled.callId, (was) => ({ ...was, recorded: now })),
      () => {
        recording.current = null;
      },
    );
  });
  useEffect(() => {
    if (on && card != null && outcome != null && outcome !== card.recorded) record(card, outcome);
  }, [on, card, outcome]);

  const tableName = (tableId: string, fallback: string) =>
    planNow()?.tables.find((one) => one.id === tableId)?.name ?? fallback;

  const acts = (shown: HeldSeatCard): SeatCardActs => ({
    accept: (tableId) => {
      if (off || busy.current) return;
      const rows = pendingSeatRows(shown, planNow()).filter(
        (row) => row.at === 'pending' && (tableId == null || row.tableId === tableId),
      );
      if (rows.length === 0) return;
      const names = (ids: readonly string[]) =>
        ids.map((id) => tableName(id, rows.find((row) => row.tableId === id)?.name ?? ''));
      const settle = (
        accepted: readonly string[],
        refused: readonly string[],
        done: SeatDone | null,
      ) =>
        update(shown.callId, (now) => ({
          ...withSeatRows(now, (row) => {
            const sent = rows.find((one) => one.tableId === row.tableId);
            if (sent == null || row.at !== 'pending') return row;
            if (accepted.includes(row.tableId))
              return { ...row, at: 'accepted', seats: sent.seats, people: sent.people };
            return refused.includes(row.tableId) ? { ...row, at: 'stale', refused: true } : row;
          }),
          done,
        }));

      busy.current = true;
      api
        .acceptAssistantSeats(eventId, shown.callId, acceptedTables(rows))
        .then(
          (done) => {
            adopt(done.seating);
            const refusal =
              done.refused.length > 0 ? seatChangedLine(t, locale, names(done.refused)) : null;
            if (done.accepted.length === 0) {
              settle([], done.refused, shown.done ?? null);
              readOut(refusal ?? '');
              return;
            }
            const words = [
              tableId != null && done.accepted.length === 1 && refusal == null
                ? t('seatAssist.seatedAt', {
                    count: done.moves.length,
                    table: names(done.accepted)[0] ?? '',
                  })
                : t('seatAssist.seatedAll', {
                    guests: t('seatAssist.guests', { count: done.moves.length }),
                    tables: t('seatAssist.tables', { count: done.accepted.length }),
                  }),
              refusal,
            ]
              .filter((line) => line != null)
              .join(' ');
            settle(done.accepted, done.refused, {
              words,
              moves: done.moves,
              tables: done.accepted,
            });
            readOut(words);
          },
          (error: unknown) => {
            if (error instanceof ApiError && error.is('seating_proposal_changed')) {
              const ids = rows.map((row) => row.tableId);
              settle([], ids, shown.done ?? null);
              readOut(seatChangedLine(t, locale, names(ids)));
            } else readOut(t('seating.notSaved'));
          },
        )
        .finally(() => {
          busy.current = false;
        });
    },
    discard: (tableId) => {
      if (off) return;
      const open = pendingSeatRows(shown, planNow());
      if (tableId != null) {
        const row = open.find((one) => one.tableId === tableId);
        if (row == null) return;
        const words = t('seatAssist.discardedRow', {
          table: tableName(row.tableId, row.name),
          count: row.people,
        });
        update(shown.callId, (now) =>
          withSeatRows(now, (one) =>
            one.tableId === tableId ? { ...one, at: 'discarded', people: row.people } : one,
          ),
        );
        readOut(words);
        return;
      }
      const people = open.reduce((sum, row) => sum + row.people, 0);
      const handled = shown.rows.some((row) => row.at === 'accepted' || row.at === 'discarded');
      const words = t(handled ? 'seatAssist.discardedRest' : 'seatAssist.discardedCard', {
        count: people,
      });
      update(shown.callId, (now) => ({
        ...withSeatRows(now, (one) =>
          one.at === 'pending' || one.at === 'stale'
            ? {
                ...one,
                at: 'cleared',
                people: open.find((row) => row.tableId === one.tableId)?.people ?? 0,
              }
            : one,
        ),
        said: words,
      }));
      readOut(words);
    },
    undo: () => {
      const done = shown.done;
      if (off || busy.current || done == null) return;
      busy.current = true;
      api
        .undoSeating(eventId, done.moves)
        .then(
          (moved) => {
            adopt(moved.seating);
            update(shown.callId, (now) => ({
              ...withSeatRows(now, (row) =>
                done.tables.includes(row.tableId) && row.at === 'accepted'
                  ? { ...row, at: 'pending' }
                  : row,
              ),
              done: null,
            }));
            readOut(t('seating.undone'));
          },
          (error: unknown) => readOut(t(undoRefusal(error))),
        )
        .finally(() => {
          busy.current = false;
        });
    },
  });

  const offer = offers ? seatOfferOf({ manage, tools, plan }) : null;
  const group = plan == null ? null : seatGroupChip(plan.guests, locale);
  const chips =
    offer === 'chips' && empty
      ? seatChipsOf(group).map((chip) => ({ chip, words: seatChipWords(t, chip, group) }))
      : [];
  const assist: SeatingAssist | null =
    on && inSeating
      ? {
          offer: offer ?? 'explainsOnly',
          chips,
          cost: chips.length > 0 && tools != null ? costWords(t, tools.drafting) : null,
          plan,
          off,
          acts,
        }
      : null;
  const questionsOnly =
    offer === 'questionsOnly' && tools != null && !tools.drafting.on
      ? { back: backOnDate(tools.drafting.backOn, new Date()), billing }
      : null;

  const people =
    on && card != null && !card.ended && plan?.proposal == null
      ? pendingSeatRows(card, plan)
          .filter((row) => row.at === 'pending')
          .reduce((sum, row) => sum + row.people, 0)
      : 0;

  return {
    assist,
    acts,
    plan,
    off,
    people,
    questionsOnly,
    follow: (answer, call, sessionId) => {
      if (!offers || call.name !== SEATS_TOOL) return null;
      const proposed = api.callAssistantTool(eventId, {
        sessionId,
        callId: call.callId,
        name: call.name,
        args: call.args,
      });
      void proposed.finally(() => setAgain((n) => n + 1)).catch(() => undefined);

      return proposed.then((result) => ({ seats: seatCardOf(answer, call, result, planNow()) }));
    },
    toolsAgain: () => setAgain((n) => n + 1),
  };
}
