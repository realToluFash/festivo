import type { SectionColour, SeatingPlan, TableShape } from '@soirely/api-client';
import type { ChairState, FloorItem } from '@soirely/domain';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { Glyph, type GlyphName } from '../Glyph.tsx';
import { Text } from '../Text.tsx';

export const CHAIR_TAKEN = '#34343F';
export const CHAIR_EDGE = '#8B8B9A';
export const CHAIR_OFF = '#D3D3DB';
export const CHAIR_OFF_EDGE = '#6E6E7E';

/** A chair's state as a shape, beside its words. */
export const CHAIR_SIDE = tokens.sizePill;
export const TILE_SIDE = tokens.space6xl;

export function ChairMark({ state, side = CHAIR_SIDE }: { state: ChairState; side?: number }) {
  const r = side / 2 - 1.5;
  const c = side / 2;
  const k = r * 0.45;

  return (
    <Svg
      width={side}
      height={side}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {state === 'taken' && <Circle cx={c} cy={c} r={r} fill={CHAIR_TAKEN} />}
      {state === 'held' && (
        <>
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill={tokens.colorCard}
            stroke={CHAIR_TAKEN}
            strokeWidth={2}
          />
          <Path d={`M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}Z`} fill={CHAIR_TAKEN} />
        </>
      )}
      {state === 'empty' && (
        <Circle cx={c} cy={c} r={r} fill={tokens.colorCard} stroke={CHAIR_EDGE} strokeWidth={2} />
      )}
      {state === 'unusable' && (
        <>
          <Circle cx={c} cy={c} r={r} fill={CHAIR_OFF} stroke={CHAIR_OFF_EDGE} strokeWidth={2} />
          <Path
            d={`M${c - k} ${c - k}L${c + k} ${c + k}M${c + k} ${c - k}L${c - k} ${c + k}`}
            stroke={tokens.colorInkSecondary}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const SHAPES: Record<TableShape | 'row' | 'seat', ReactNode> = {
  round: (
    <>
      <Circle cx={12} cy={12} r={5} />
      <Circle cx={12} cy={3.5} r={1.5} />
      <Circle cx={12} cy={20.5} r={1.5} />
      <Circle cx={3.5} cy={12} r={1.5} />
      <Circle cx={20.5} cy={12} r={1.5} />
    </>
  ),
  rectangular: (
    <>
      <Rect x={4} y={9} width={16} height={6} rx={1.5} />
      <Circle cx={8} cy={5} r={1.5} />
      <Circle cx={16} cy={5} r={1.5} />
      <Circle cx={8} cy={19} r={1.5} />
      <Circle cx={16} cy={19} r={1.5} />
    </>
  ),
  head: (
    <>
      <Rect x={3} y={7} width={18} height={5} rx={1.5} />
      <Circle cx={7} cy={17} r={1.5} />
      <Circle cx={12} cy={17} r={1.5} />
      <Circle cx={17} cy={17} r={1.5} />
    </>
  ),
  cocktail: (
    <>
      <Circle cx={12} cy={12} r={3.5} />
      <Rect x={10} y={2.5} width={4} height={4} rx={1} />
      <Rect x={10} y={17.5} width={4} height={4} rx={1} />
      <Rect x={2.5} y={10} width={4} height={4} rx={1} />
      <Rect x={17.5} y={10} width={4} height={4} rx={1} />
    </>
  ),
  row: (
    <>
      <Circle cx={4.5} cy={12} r={2} />
      <Circle cx={9.5} cy={12} r={2} />
      <Circle cx={14.5} cy={12} r={2} />
      <Circle cx={19.5} cy={12} r={2} />
    </>
  ),
  seat: <Circle cx={12} cy={12} r={4} />,
};

const SECTION_INK: Partial<Record<SectionColour, string>> = {
  blue: tokens.optionBlue,
  purple: tokens.optionPurple,
  rose: tokens.optionRose,
  teal: tokens.optionTeal,
};

/** A table's, row's or seat's shape on a tile, drawn in its section's colour. */
export function ShapeTile({ plan, item }: { plan: SeatingPlan; item: FloorItem }) {
  const shape = item.kind === 'table' ? item.one.shape : item.kind;
  const colour = plan.sections.find((one) => one.id === item.one.sectionId)?.colour;

  return (
    <View {...hidden} style={styles.tile}>
      <Svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke={(colour == null ? null : SECTION_INK[colour]) ?? tokens.colorInkSecondary}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {SHAPES[shape]}
      </Svg>
    </View>
  );
}

export function GlyphTile({ name, large = false }: { name: GlyphName; large?: boolean }) {
  return (
    <View {...hidden} style={[styles.tile, large && styles.large]}>
      <Glyph
        name={name}
        size={large ? 26 : tokens.sizeMark}
        ink={tokens.colorInkSecondary}
        weight={large ? 1.9 : 2}
      />
    </View>
  );
}

export function CountBadge({ n }: { n: number }) {
  return (
    <View {...hidden} style={[styles.tile, styles.count]}>
      <Text size={16} weight="bold" accessible={false} style={styles.accent}>
        {String(n)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: TILE_SIDE,
    height: TILE_SIDE,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  large: {
    width: tokens.sizeListRow,
    height: tokens.sizeListRow,
    borderRadius: tokens.radiusCardDesktop,
  },
  count: { backgroundColor: tokens.colorAccentTint },
  accent: { color: tokens.colorAccentText },
});
