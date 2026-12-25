import { tokens } from '../theme/tokens.ts';

export const SELECT_SIZE = 15;
export const SELECT_CHEVRON = 16;
/** What a select box draws around its value: its edges, its padding, and the chevron with its gap. */
const SELECT_AROUND = 2 + 2 * tokens.spaceLg + tokens.spaceSm + SELECT_CHEVRON;

/** Whether two select boxes side by side in `row` each hold a word `word` wide; true until both are measured (sc-207371). */
export function selectsHold(row: number, word: number): boolean {
  if (row === 0 || word === 0) return true;

  return Math.ceil(word) + 1 <= (row - tokens.spaceMd) / 2 - SELECT_AROUND;
}

export const SEAT_LABEL = 64;
export const SEAT_LABEL_SIZE = 14;
export const CHAIR_SAYS_SIZE = 14.5;
/** An open row's chairs reach past the List on both sides, and sit in from the left under the table's name. A chosen chair's words end `chosen` sooner, and only a chair with no action can be chosen. */
export const CHAIR_ROW = {
  reach: 10,
  left: 42,
  right: 10,
  mark: 20,
  gap: tokens.spaceMd,
  chosen: tokens.spaceSm,
} as const;
/** Where a chair's label starts: the row's inset, the chair's mark and the gap after it. */
export const CHAIR_LEFT = CHAIR_ROW.left + CHAIR_ROW.mark + CHAIR_ROW.gap;

/** Drawn widths: the List's own, the longest chair label on one line, its widest word, the widest word of what each chair says, and the widest action, 0 where no chair has one. */
export interface ChairWidths {
  room: number;
  label: number;
  word: number;
  name: number;
  action: number;
}

export interface ChairLayout {
  label: number;
  under: boolean;
}

/** Where a chair's name starts, so the access needs below it line up with it as the label widens. */
export function chairNameLeft(layout: ChairLayout | null): number {
  return CHAIR_LEFT + (layout?.label ?? SEAT_LABEL) + CHAIR_ROW.gap;
}

/** One layout for every chair of the table, so labels, names and actions line up (sc-207371). The label takes one line where the words beside it still fit whole, or its widest word with the number under it; `under` puts the action below the name where even that leaves too little. Null until measured. */
export function chairLayout(widths: ChairWidths): ChairLayout | null {
  const { room, label, word, name, action } = widths;
  if ([room, label, word, name].includes(0)) return null;
  const { reach, left, right, mark, gap, chosen } = CHAIR_ROW;
  const whole = (width: number) => Math.ceil(width) + 1;
  const inset = action === 0 ? chosen : 0;
  const shared = room + 2 * reach - left - right - mark - 2 * gap - inset - whole(name);
  const beside = action === 0 ? 0 : whole(action) + gap;
  const line = Math.max(SEAT_LABEL, whole(label));
  const wrapped = Math.max(SEAT_LABEL, whole(word));

  if (line + beside <= shared) return { label: line, under: false };
  if (wrapped + beside <= shared) return { label: wrapped, under: false };
  return { label: line <= shared ? line : wrapped, under: action > 0 };
}
