import { tokens } from '../../theme/tokens.ts';

/** The pattern's new sizes and colours, by the names they take in docs/design/tokens.mjs once the owner approves them. */
export const PROPOSED = {
  colorPageGrouped: tokens.colorInset,
  typeControl: { size: 17, weight: 'regular', lineHeight: 1.3 },
  typeCardHeading: { size: 17, weight: 'bold', lineHeight: 1.3 },
  typeTileValue: { size: 17, weight: 'semibold', lineHeight: 1.25 },
  typeStatus: { size: 13, weight: 'semibold', lineHeight: 1.2 },
  trackingGroupName: 1.2,
  sizeStatusPill: 28,
  sizeBarGlyph: 19,
  sizeChevron: 18,
  sizeEmptyGlyph: 28,
  sizeFactTile: 76,
  sizeEmptyMark: 64,
  sizeMenu: 264,
  radiusMenu: 14,
  sizeReadingColumn: 600,
} as const;
