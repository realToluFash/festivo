import {
  type Floor,
  type FloorProposal,
  type FloorStep,
  type Refusal,
  ALL_LEFT_OUT,
  GOOD,
  PRICE,
  SAMPLE_LEFT_OUT,
  acceptThings,
  colleagueAdds,
  discardThings,
  hallPlan,
  sampleRows,
  startedAgain,
  undoGone,
} from './floorPlan.ts';
import { type Ui, freshUi } from './seatingSeed.ts';

export const FLOOR_STATES = {
  floorAsk: 'The floor-plan action with its cost line',
  floorExactly: 'Exactly 40 credits: offered',
  floorShort: 'Too few credits: not offered, with Add credits (billing.manage)',
  floorShortAsk: 'Too few credits, with Ask an owner',
  floorShortAsked: 'Too few credits, the owner sent the link',
  floorNoSize: 'A room with no size yet',
  floorExplainsOnly: 'Explains only, without Manage seating',
  floorChosen: 'A file chosen',
  floorUploading: 'Uploading',
  floorFailed: 'The upload failed',
  floorQuestionFailed: 'A question failed, for contrast',
  floorSmall: 'Refused: long edge under 1,000 px',
  floorHeavy: 'Refused: over 10 MB',
  floorType: 'Refused: a type that can’t be read',
  floorPages: 'Refused: more than one page',
  floorOutOfCredits: 'Refused by the server: out of credits',
  floorProposed: 'The proposal',
  floorRenamed: 'A renamed table',
  floorLeftOut: 'Left out, with each reason',
  floorAccepted: 'One feature and one table accepted, with Undo',
  floorDiscarded: 'One discarded',
  floorAcceptAll: 'Then Accept all: no action while Undo is offered',
  floorAgain: 'Every item decided and Undo gone: the action is back',
  floorStartAgain: 'Start again asks first while an item is undecided',
  floorRefused: 'One refused alone: it overlaps a new table',
  floorNameTaken: 'One refused alone: its name was taken since',
  floorPlay: 'In play: a colleague’s Table 12 is already in the way of Table 7',
  floorAllLeftOut: 'Everything left out, 0 credits',
  floorNothing: 'Nothing to propose, 0 credits',
  floorLeftOutFr: 'The longest French reason',
} as const;
export type FloorState = keyof typeof FLOOR_STATES;

export function floorStateOf(raw: string | null): FloorState | null {
  return raw != null && Object.hasOwn(FLOOR_STATES, raw) ? (raw as FloorState) : null;
}

const CREDITS = 240;

function hallUi(floor: Partial<Floor>): Ui {
  return {
    ...freshUi(),
    plan: hallPlan(),
    people: [],
    camera: { s: 0.25, cx: 1200, cy: 255 },
    tab: 'arrange',
    floor: {
      manage: true,
      canBuy: true,
      asked: false,
      credits: CREDITS,
      step: { at: 'idle' },
      proposal: null,
      ...floor,
    },
  };
}

const at = (step: FloorStep, more: Partial<Floor> = {}) => hallUi({ step, ...more });
const refused = (why: Refusal) => at({ at: 'refused', why });

function proposedUi(more: Partial<FloorProposal> = {}): Ui {
  const proposal = {
    file: GOOD,
    rows: sampleRows(),
    leftOut: SAMPLE_LEFT_OUT,
    held: hallPlan().items.map((item) => item.id),
    charged: PRICE,
    ...more,
  };

  return at({ at: 'proposed' }, { proposal, credits: CREDITS - proposal.charged });
}

const scrolled = (ui: Ui, scrollTo: string): Ui =>
  ui.floor == null ? ui : { ...ui, floor: { ...ui.floor, scrollTo } };

export function floorSeedOf(state: FloorState): Ui {
  switch (state) {
    case 'floorAsk':
      return at({ at: 'idle' });
    case 'floorExactly':
      return at({ at: 'idle' }, { credits: PRICE });
    case 'floorShort':
      return at({ at: 'idle' }, { credits: PRICE - 1 });
    case 'floorShortAsk':
      return at({ at: 'idle' }, { credits: PRICE - 1, canBuy: false });
    case 'floorShortAsked':
      return at({ at: 'idle' }, { credits: PRICE - 1, canBuy: false, asked: true });
    case 'floorNoSize':
      return { ...at({ at: 'idle' }), plan: { room: null, items: [], sections: [] }, camera: null };
    case 'floorExplainsOnly':
      return { ...at({ at: 'idle' }, { manage: false }), readOnly: true };
    case 'floorChosen':
      return at({ at: 'chosen', file: GOOD });
    case 'floorUploading':
      return at({ at: 'uploading', file: GOOD, percent: 0.62, still: true });
    case 'floorFailed':
      return at({ at: 'failed', file: GOOD });
    case 'floorQuestionFailed':
      return at({ at: 'idle' }, { question: 'How many tables of ten fit beside the stage?' });
    case 'floorSmall':
      return refused('small');
    case 'floorHeavy':
      return refused('heavy');
    case 'floorType':
      return refused('type');
    case 'floorPages':
      return refused('pages');
    case 'floorOutOfCredits':
      return at({ at: 'outOfCredits', file: GOOD }, { credits: 12 });
    case 'floorProposed':
      return proposedUi();
    case 'floorRenamed':
      return scrolled(proposedUi(), 'p5');
    case 'floorLeftOut':
      return scrolled(proposedUi(), 'end');
    case 'floorAccepted':
      return acceptThings(acceptThings(proposedUi(), ['p9']), ['p1']);
    case 'floorDiscarded':
      return scrolled(discardThings(proposedUi(), 'p5'), 'p3');
    case 'floorAcceptAll':
      return scrolled(acceptThings(discardThings(proposedUi(), 'p5'), null), 'p3');
    case 'floorAgain':
      return scrolled(undoGone(acceptThings(discardThings(proposedUi(), 'p5'), null)), 'p3');
    case 'floorStartAgain':
      return startedAgain(undoGone(acceptThings(proposedUi(), ['p1'])));
    case 'floorRefused':
      return scrolled(
        acceptThings(colleagueAdds(proposedUi(), 'Table 12', 1680, 270), ['p4']),
        'p3',
      );
    case 'floorNameTaken':
      return scrolled(
        acceptThings(colleagueAdds(proposedUi(), 'Table 8', 2130, 880), ['p5']),
        'p4',
      );
    case 'floorPlay':
      return colleagueAdds(proposedUi(), 'Table 12', 1680, 270);
    case 'floorAllLeftOut':
      return proposedUi({ rows: [], leftOut: ALL_LEFT_OUT, charged: 0 });
    case 'floorNothing':
      return at({
        at: 'nothingSeen',
        file: { name: 'venue-front.jpg', what: 'JPEG · 2.8 MB · 4,032 × 3,024 px' },
      });
    case 'floorLeftOutFr': {
      const ui = scrolled(proposedUi(), 'end');

      return ui.floor == null ? ui : { ...ui, floor: { ...ui.floor, fr: true } };
    }
  }
}

export const FLOOR_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'The room proposed from a floor plan (sc-3996) · 1280 × 800',
    states: (Object.keys(FLOOR_STATES) as FloorState[]).map((state) => ({
      to: `/demo/events/evt-wed-4/seating?state=${state}`,
      name: FLOOR_STATES[state],
    })),
  },
];
