import { guestOf, seatingName } from '@soirely/domain';

import type { Pad } from './seatingPad.ts';
import { type BarPress, PRESS_WORDS, barOf } from './seatingRoomBar.ts';
import { type Speech, placeCalled, shortLine } from './seatingRoomWords.ts';

export type PadPress = BarPress | 'just' | 'centre' | 'stop';

export interface PadBar {
  stays: boolean;
  words: string;
  detail: string | null;
  presses: readonly { press: PadPress; label: string }[];
  /** Over the room, or over the zoom at its foot. */
  at: 'top' | 'foot';
}

export interface Across {
  room: number;
  scale: number;
}

const LETTER_WIDE = 7.4;
const PRESS_LETTER_WIDE = 7;
const ENDS = 22;
const PRESS_ENDS = 38;

function fits(words: string, press: string | undefined, { room, scale }: Across): boolean {
  const button = press == null ? 0 : press.length * PRESS_LETTER_WIDE * scale + PRESS_ENDS;

  return words.length * LETTER_WIDE * scale + ENDS + button <= room;
}

const ON_TOP = new Set(['seated', 'swapped', 'undone', 'undoRefused', 'unseated']);

function belongsOnTop({ floor, chairFirst, view }: Pad): boolean {
  const { said, failed, chair, picked } = floor;
  if (view !== 'room' || failed != null || chair != null) return false;
  if (said == null) return picked != null;

  return ON_TOP.has(said.kind) && !(said.kind === 'seated' && chairFirst);
}

/** A short line with its one press stands over the room, near where the finger just was. The rest go to the foot, clear of the tables, and in Tables and List all of them do. */
export function padBarOf(speech: Speech, pad: Pad, across: Across): PadBar | null {
  const { t } = speech;
  const { floor, placing } = pad;
  const { plan, short } = floor;
  if (plan == null || floor.swap != null || (pad.dropped && floor.sending != null)) return null;
  if (placing != null && floor.said == null)
    return {
      stays: true,
      words: t(`seating.placingTap.${placing}`),
      detail: null,
      presses: [
        { press: 'centre', label: t('seating.placeCentre') },
        { press: 'stop', label: t('seating.stopPlacing') },
      ],
      at: 'foot',
    };
  const guest = short == null ? null : guestOf(plan, short.placement.guestId);
  if (short != null && guest != null) {
    const name = seatingName(t, guest);

    return {
      stays: true,
      words: shortLine(
        t,
        placeCalled(t, plan, short.placement.placeId),
        short.free,
        name,
        short.party,
      ),
      detail: null,
      presses: [
        { press: 'just', label: t('seating.seatJust', { name }) },
        { press: 'cancel', label: t('seating.cancel') },
      ],
      at: 'foot',
    };
  }
  const bar = barOf(speech, floor);
  if (bar == null) return null;
  const presses = bar.presses.map((press) => ({ press, label: t(PRESS_WORDS[press]) }));
  const line = bar.detail == null && presses.length < 2;

  return {
    ...bar,
    presses,
    at: line && belongsOnTop(pad) && fits(bar.words, presses[0]?.label, across) ? 'top' : 'foot',
  };
}
