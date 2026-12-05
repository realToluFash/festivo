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
  wrapsLabel: { flexShrink: 1, lineHeight: 22 },
} as const;

/** Checking adds only the mark's gap, so the button keeps its height at every text size (sc-120407). */
export function actionBox(wraps: boolean, busy: boolean) {
  return [actionBoxes.action, wraps && actionBoxes.wraps, busy && actionBoxes.checking];
}

export function labelBox(wraps: boolean) {
  return wraps ? actionBoxes.wrapsLabel : null;
}
