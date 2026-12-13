import {
  type AssistantAnswer,
  type AssistantTools,
  type Seating,
  type SeatingPlan,
} from '@soirely/api-client';
import {
  type SeatChip,
  type SeatOffer,
  SEATS_TOOL,
  autoProposalOn,
  pendingSeatRows,
  seatCardOf,
  seatChipWords,
  seatChipsOf,
  seatGroupChip,
  seatOfferOf,
  settledSeatOutcome,
  unseatedComing,
} from '@soirely/domain';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { talks } from '../../kit/assistantStore.ts';
import { backOnDate } from '../../kit/runningOrderDraft.ts';
import { keptPlan } from '../../kit/seatingKept.ts';
import { type HeldSeatCard, type SeatCardActs, seatCardActs } from '../../kit/seatCardActs.ts';
import { readOut } from '../ReadOut.tsx';
import { costWords } from './draftWords.ts';
import type { Conversation } from './EventAssistant.tsx';
import type { QuestionsOnlyState } from './QuestionsOnly.tsx';
import { shareSeatCard, sharedSeatsNow, useSeatProposalShared } from './seatProposalStore.ts';

export const SEATING_CONTEXT = 'seating';

export type { HeldSeatCard, SeatCardActs, SeatDone } from '../../kit/seatCardActs.ts';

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

  const acts = (shown: HeldSeatCard): SeatCardActs =>
    seatCardActs(shown, {
      eventId,
      off,
      busy,
      t,
      locale,
      saves: api,
      planNow,
      update,
      adopt,
      readOut,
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
