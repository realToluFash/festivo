import { PROPOSED_AT } from './autoSeat.ts';
import type { Allowance } from './assistantDraft.ts';
import { ALLOWANCE } from './assistantDraft.ts';
import { type Chair, PRIYA, type Plan } from './seating.ts';
import {
  type Chip,
  type SeatState,
  SA,
  SEAT_STATES,
  SEAT_STATE_NAMES,
  acceptSeats,
  discardSeats,
  endedByAuto,
  proposedOn,
} from './seatAssist.ts';
import { type Ui, freshUi, proposedUi, seedOf } from './seatingSeed.ts';

/** The panel's side of a state: who is asking, and what was asked before the page opened. */
export interface SeatStart {
  manage: boolean;
  draftingOn: boolean;
  canBuy: boolean;
  allowance: Allowance;
  typed: string;
  asked: Chip | null;
  fr: boolean;
}

export const ASKER: SeatStart = {
  manage: true,
  draftingOn: true,
  canBuy: true,
  allowance: ALLOWANCE.included,
  typed: '',
  asked: null,
  fr: false,
};

/** A colleague takes Table 8's last chair after the proposal, as sc-4019's autoChanged does: the table has changed. */
export function changedEight(ui: Ui): Ui {
  const plan: Plan = {
    ...ui.plan,
    items: ui.plan.items.map((item) =>
      item.id === 't8'
        ? {
            ...item,
            chairs: item.chairs.map((chair, index): Chair =>
              index === 9
                ? { state: 'taken', who: 'Hugo Lambert', party: 'hugo', reply: 'notSure' }
                : chair,
            ),
          }
        : item,
    ),
  };

  return { ...ui, plan, tray: ui.tray.filter((party) => party.id !== 'hugo') };
}

function seatUi(base: Ui = freshUi()): Ui {
  return { ...base, tab: 'seat', save: 'saved' };
}

/** Tables 4, 8 and 10 in view, near enough that a proposed chair shows its "?". */
const NEAR = { s: 0.45, cx: 1590, cy: 800 };

export function seatSeedOf(state: SeatState): { ui: Ui; start: SeatStart } {
  const proposed = proposedOn({ ...seatUi(), camera: NEAR }, 'everyone');
  const asked = { ...ASKER, asked: 'everyone' as const };

  switch (state) {
    case 'seatAskEmpty':
      return { ui: seatUi(), start: ASKER };
    case 'seatAskCredits':
      return { ui: seatUi(), start: { ...ASKER, allowance: ALLOWANCE.credits } };
    case 'seatAskTyped':
      return { ui: seatUi(), start: { ...ASKER, typed: SA.typedAsk } };
    case 'seatProposed':
      return { ui: { ...proposed, spoken: '' }, start: asked };
    case 'seatProposedList':
      return { ui: { ...proposed, view: 'list', listOpen: 't4', spoken: '' }, start: asked };
    case 'seatAccepted':
      return { ui: acceptSeats(proposed, ['t8']), start: asked };
    case 'seatStale':
      return { ui: acceptSeats(changedEight(proposed), ['t8']), start: asked };
    case 'seatAllOneRefused':
      return { ui: acceptSeats(changedEight(proposed), null), start: asked };
    case 'seatRowDiscarded':
      return { ui: discardSeats(proposed, 't4'), start: asked };
    case 'seatCardDiscarded':
      return { ui: discardSeats(proposed, null), start: asked };
    case 'seatCardDiscardedRest':
      return { ui: discardSeats(acceptSeats(proposed, ['t8']), null), start: asked };
    case 'seatNobody':
      return { ui: seatUi(seedOf('everyoneSeated')), start: ASKER };
    case 'seatAutoHas':
      return { ui: seatUi(seedOf('autoProposed')), start: ASKER };
    case 'seatAutoEnded':
      return { ui: endedByAuto(proposedUi(proposed, PRIYA, PROPOSED_AT)), start: asked };
    case 'seatQuestionsOnly':
      return { ui: seatUi(), start: { ...ASKER, draftingOn: false } };
    case 'seatQuestionsOnlyAsk':
      return { ui: seatUi(), start: { ...ASKER, draftingOn: false, canBuy: false } };
    case 'seatExplainsOnly':
      return { ui: { ...seatUi(), readOnly: true }, start: { ...ASKER, manage: false } };
    case 'seatOver500':
      return {
        ui: { ...proposedOn(seatUi(), 'everyone', { sent: 500, total: 640 }), spoken: '' },
        start: asked,
      };
    case 'seatLeftOutFr': {
      const one = proposedOn(seatUi(), 'everyone');

      return {
        ui:
          one.assist == null
            ? one
            : {
                ...one,
                assist: {
                  ...one.assist,
                  leftOut: one.assist.leftOut.map((left) => ({ ...left, reason: 'outOfReach' })),
                },
                spoken: '',
              },
        start: { ...asked, fr: true },
      };
    }
  }
}

const SEATING = '/demo/events/evt-wed-4/seating';

export const SEAT_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'Seating with the assistant panel open (sc-3993) · 1280 × 800',
    states: SEAT_STATES.map((state) => ({
      to: `${SEATING}?state=${state}`,
      name: SEAT_STATE_NAMES[state],
    })),
  },
];
