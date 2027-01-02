import { tokens } from '../theme/tokens.ts';

export const actionBoxes = {
  action: {
    minHeight: tokens.sizeHit,
    minWidth: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
  },
  wraps: { maxWidth: '100%', paddingVertical: 11 },
  checking: { gap: tokens.spaceSm },
  ends: { maxWidth: '100%' },
  endsLabel: { minWidth: 0, textAlign: 'right' },
  wrapsLabel: { flexShrink: 1, lineHeight: 22 },
} as const;

export const cellBoxes = {
  shared: { flexDirection: 'row', alignItems: 'flex-start' },
  layer: { width: '100%', flexShrink: 0 },
  over: { marginLeft: '-100%' },
  unseen: { opacity: 0 },
} as const;

/** Checking adds only the mark's gap, so the button keeps its height at every text size (sc-120407). */
export function actionBox(wraps: boolean, busy: boolean) {
  return [actionBoxes.action, wraps && actionBoxes.wraps, busy && actionBoxes.checking];
}

export function labelBox(wraps: boolean) {
  return wraps ? actionBoxes.wrapsLabel : null;
}

export type CellLine = { words: string; seen: boolean };

/** Checking lays its line over the consequence, which stays unseen beneath it, so the row keeps its height (sc-120407). */
export function consequenceCell(
  consequence: string,
  checking: string | null | undefined,
): readonly [CellLine] | readonly [CellLine, CellLine] {
  return checking != null
    ? [
        { words: consequence, seen: false },
        { words: checking, seen: true },
      ]
    : [{ words: consequence, seen: true }];
}
