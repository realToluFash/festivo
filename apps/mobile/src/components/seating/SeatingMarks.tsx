import type { SectionColour, SeatingPlan, TableShape } from '@soirely/api-client';
import type { ChairState, FloorItem } from '@soirely/domain';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

import { useTranslation } from 'react-i18next';

import { dateLocale } from '../../i18n/index.ts';
import { hexOf, mixed, rgbOf } from '../../kit/scrim.ts';
import { proposedLine } from '../../kit/seatingProposed.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph, type GlyphName } from '../Glyph.tsx';
import { Text } from '../Text.tsx';
import { useProposedSeats } from './proposedSeats.ts';

/** A chair's state as a shape, beside its words. */
export const CHAIR_SIDE = tokens.sizePill;
export const TILE_SIDE = tokens.space6xl;

/** sc-4019's Proposed look, for the assistant's proposal only (sc-147449): a dashed amber outline and a "?", never colour alone. */
export type ChairLook = ChairState | 'proposed';

export function ChairMark({ state, side = CHAIR_SIDE }: { state: ChairLook; side?: number }) {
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
      {state === 'proposed' && (
        <>
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill={tokens.colorAttentionWash}
            stroke={tokens.colorAttention}
            strokeWidth={2}
            strokeDasharray="3 2"
          />
          <SvgText
            x={c}
            y={c + side * 0.2}
            fontSize={Math.max(12, side * 0.6)}
            fontWeight="700"
            fill={tokens.colorAttentionText}
            textAnchor="middle"
          >
            ?
          </SvgText>
        </>
      )}
      {state === 'taken' && <Circle cx={c} cy={c} r={r} fill={tokens.seatTaken} />}
      {state === 'held' && (
        <>
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill={tokens.colorCard}
            stroke={tokens.seatTaken}
            strokeWidth={2}
          />
          <Path d={`M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}Z`} fill={tokens.seatTaken} />
        </>
      )}
      {state === 'empty' && (
        <Circle
          cx={c}
          cy={c}
          r={r}
          fill={tokens.colorCard}
          stroke={tokens.seatEdge}
          strokeWidth={2}
        />
      )}
      {state === 'unusable' && (
        <>
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill={tokens.seatUnusable}
            stroke={tokens.seatUnusableEdge}
            strokeWidth={2}
          />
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

export const SECTION_INK: Record<SectionColour, string> = {
  blue: tokens.optionBlue,
  purple: tokens.optionPurple,
  plum: tokens.sectionPlum,
  wine: tokens.sectionWine,
  rose: tokens.optionRose,
  brown: tokens.sectionBrown,
  olive: tokens.sectionOlive,
  teal: tokens.optionTeal,
};

function mix(over: string, share: number, under: string): string {
  return hexOf(mixed(rgbOf(under), rgbOf(over), share));
}

/** sc-4719's six colleagues' colours, a chip's and its ring's, in the order they arrived: mixed from the tokens as the desk's seating.css mixes them, so a colleague is one colour on both. */
const PRESENCE_INK = [
  mix(mix(tokens.optionBlue, 0.7, tokens.optionTeal), 0.75, tokens.colorInk),
  mix(tokens.colorAccent, 0.85, tokens.colorBroken),
  mix(mix(tokens.colorBroken, 0.45, tokens.colorAccent), 0.95, tokens.colorInk),
  mix(mix(tokens.colorBroken, 0.85, tokens.colorAccent), 0.85, tokens.colorInk),
  mix(mix(tokens.optionTeal, 0.5, tokens.colorInk), 0.75, tokens.optionBlue),
  mix(mix(tokens.optionBlue, 0.15, tokens.colorAccent), 0.65, tokens.colorInk),
];

export function presenceInk(tone: number): string {
  return PRESENCE_INK[tone % PRESENCE_INK.length] ?? tokens.colorInk;
}

/** A table's, row's or seat's shape on a tile, drawn in its section's colour. */
export function ShapeTile({
  plan,
  item,
  side = TILE_SIDE,
}: {
  plan: SeatingPlan;
  item: FloorItem;
  side?: number;
}) {
  const shape = item.kind === 'table' ? item.one.shape : item.kind;
  const colour = plan.sections.find((one) => one.id === item.one.sectionId)?.colour;

  return (
    <BareShapeTile
      shape={shape}
      ink={colour == null ? tokens.colorInkSecondary : SECTION_INK[colour]}
      side={side}
    />
  );
}

export function BareShapeTile({
  shape,
  ink = tokens.colorInkSecondary,
  side = TILE_SIDE,
}: {
  shape: TableShape | 'row' | 'seat';
  ink?: string;
  side?: number;
}) {
  return (
    <View {...hidden} style={[styles.tile, { width: side, height: side }]}>
      <SeatIcon shape={shape} size={Math.round(side * 0.6)} ink={ink} weight={2} />
    </View>
  );
}

const ICONS = {
  minus: ['M5 12h14'],
  plus: ['M12 5v14', 'M5 12h14'],
  fit: [
    'M4 9V5a1 1 0 0 1 1-1h4',
    'M15 4h4a1 1 0 0 1 1 1v4',
    'M20 15v4a1 1 0 0 1-1 1h-4',
    'M9 20H5a1 1 0 0 1-1-1v-4',
  ],
  map: ['M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z', 'M9 4v14', 'M15 6v14'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3.5 6h.01', 'M3.5 12h.01', 'M3.5 18h.01'],
  cards: ['M3 3h8v8H3z', 'M13 3h8v8h-8z', 'M3 13h8v8H3z', 'M13 13h8v8h-8z'],
  chevdown: ['m6 9 6 6 6-6'],
  print: ['M6 9V3h12v6', 'M5 9h14a2 2 0 0 1 2 2v6H3v-6a2 2 0 0 1 2-2z', 'M6 14h12v7H6z'],
  cloudoff: [
    'M3 3l18 18',
    'M8.5 6.3A6 6 0 0 1 17.6 10H18a4 4 0 0 1 2.4 7.2',
    'M16 18H7a5 5 0 0 1-1.6-9.7',
  ],
} as const;

export type SeatIconName = keyof typeof ICONS;

export function SeatIcon({
  name,
  shape,
  size = 18,
  ink,
  weight = 2.1,
}: {
  name?: SeatIconName;
  shape?: TableShape | 'row' | 'seat';
  size?: number;
  ink: string;
  weight?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={ink}
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...hidden}
    >
      {shape != null ? SHAPES[shape] : ICONS[name ?? 'plus'].map((d) => <Path key={d} d={d} />)}
    </Svg>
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

/** A table's dashed seats in words, under its name on a Tables card and a List row (sc-147449). Seating's label says them its own way. */
export function ProposedLine({ placeId }: { placeId: string }) {
  const { t } = useTranslation();
  const line = proposedLine(t, dateLocale(), useProposedSeats(), placeId);
  if (line == null) return null;

  return (
    <View style={styles.proposedLine} testID={`seating.proposed.${placeId}`}>
      <ChairMark state="proposed" side={16} />
      <Text size={13} weight="semibold" accessible={false} style={styles.proposedWords}>
        {line}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  proposedLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  proposedWords: { flex: 1 },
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
