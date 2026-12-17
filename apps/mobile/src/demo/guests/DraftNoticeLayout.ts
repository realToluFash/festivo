import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

type Box = {
  flexDirection?: 'row' | 'column';
  flexWrap?: 'wrap';
  alignItems?: 'center' | 'stretch';
  alignSelf?: 'flex-start';
  gap?: number;
  flex?: number;
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: number;
  minWidth?: number;
  marginTop?: number;
};

export type DraftNoticeLayout = {
  stacked: boolean;
  row: Box;
  says: Box;
  mark: Box;
  line: Box;
};

/** sc-185025: the circle and its sentence share one row of their own, so the sentence never competes with Make live for the circle's line. */
export function draftNoticeLayout(fontScale: number): DraftNoticeLayout {
  const stacked = atAccessibilitySizes(fontScale);
  return {
    stacked,
    row: stacked
      ? { flexDirection: 'column', alignItems: 'stretch', gap: tokens.spaceMd }
      : { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceMd },
    says: stacked
      ? { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd }
      : {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.spaceMd,
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 180,
        },
    mark: stacked ? { alignSelf: 'flex-start', marginTop: tokens.spaceXxs } : {},
    line: { flex: 1, minWidth: 0 },
  };
}
