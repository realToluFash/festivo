import type { ReactNode, Ref } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { hiddenBehind } from '../layerHooks.ts';
import {
  Mark,
  PillWords,
  type StageGlyph,
  Tile,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { SteadyWords, type Turns } from '../SteadyWords.tsx';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { Card, QUIET } from './AddingGuestsParts.tsx';

/** A value picked rather than typed, and a companion's name. */
export const PICKED_TEXT_SIZE = 17;

export function FormCard({
  cardRef,
  glyph,
  title,
  children,
}: {
  cardRef: Ref<ViewInstance>;
  glyph: StageGlyph;
  title: string;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';

  return (
    <PlainCard cardRef={cardRef}>
      <FormHeading glyph={glyph} title={title} />
      <View style={[styles.fields, !phone && styles.fieldsPad]}>{children}</View>
    </PlainCard>
  );
}

/** `rows` for a card whose last line has room of its own under it. */
export function PlainCard({
  cardRef,
  rows = false,
  children,
}: {
  cardRef?: Ref<ViewInstance>;
  rows?: boolean;
  children: ReactNode;
}) {
  return (
    <Card ref={cardRef} style={[styles.card, rows && styles.cardOfRows]}>
      {children}
    </Card>
  );
}

export function FormHeading({
  glyph,
  title,
  titleRef,
  end,
}: {
  glyph: StageGlyph;
  title: string;
  titleRef?: Ref<TextHandle> | undefined;
  end?: ReactNode;
}) {
  const stacked = useStacked();
  const tile = <Tile glyph={glyph} colour={BOARD.colorGuests} />;
  const words = (
    <Wording
      {...(titleRef != null && { ref: titleRef })}
      size={17}
      weight="bold"
      accessible
      heading
      style={stacked ? styles.headingWhole : styles.headingTitle}
    >
      {title}
    </Wording>
  );
  if (stacked)
    return (
      <View style={[styles.heading, styles.wraps]}>
        {tile}
        {words}
        {end}
      </View>
    );

  return (
    <View style={styles.heading}>
      {tile}
      <View style={[styles.headingWords, styles.wraps]}>
        {words}
        {end}
      </View>
    </View>
  );
}

/** The bar's Add and Done: 36 to look at, and 44 each way to touch. */
export function BarVerb({
  label,
  busyLabel,
  turns,
  off = false,
  onPress,
  testID,
}: {
  label: string;
  /** While its save is on its way. */
  busyLabel?: string | undefined;
  /** All it says in turn, and the width there is for the button. */
  turns?: Turns;
  off?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const busy = busyLabel != null;
  const waits = off || busy;
  const words = busyLabel ?? label;
  const stacked = useStacked();
  const look = {
    size: 15,
    line: 1.2,
    weight: 'semibold',
    ink: waits ? tokens.colorInkSecondary : tokens.colorInkOnDark,
  } as const;
  useSendingWords(busyLabel);

  return (
    <Pressable
      onPress={onPress}
      disabled={waits}
      style={({ pressed }) => [styles.verbArea, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      accessibilityState={{ disabled: waits, busy }}
      testID={testID}
    >
      {!stacked && turns != null && (
        <View style={styles.verbRoom} pointerEvents="none" {...hiddenBehind(true)}>
          {turns.all.map((one) => (
            <PillWords key={one} {...look}>
              {one}
            </PillWords>
          ))}
        </View>
      )}
      <View style={[styles.verb, waits ? styles.verbOff : jewelled('violet', 14)]}>
        {stacked && turns != null && turns.wide > 0 ? (
          <SteadyWords
            {...look}
            all={turns.all}
            room={turns.wide - 2 * styles.verb.paddingHorizontal}
          >
            {words}
          </SteadyWords>
        ) : (
          <PillWords {...look}>{words}</PillWords>
        )}
      </View>
    </Pressable>
  );
}

export function Choice({
  label,
  shown,
  chosen,
  onPress,
  ref,
  testID,
}: {
  label: string;
  shown: string;
  chosen: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const chevron = useMarkSize(18);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${shown}`}
      testID={testID}
    >
      <Wording
        size={PICKED_TEXT_SIZE}
        line={1.2}
        ink={chosen ? tokens.colorInk : tokens.colorInkSecondary}
        style={styles.grow}
      >
        {shown}
      </Wording>
      <Mark name="down" size={chevron} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

export function Chip({
  words,
  on,
  allergy,
  row,
  onPress,
  testID,
}: {
  words: string;
  on: boolean;
  allergy: boolean;
  /** How wide the row is that it stands in. */
  row: number;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(16);
  const stacked = useStacked();
  const look = {
    size: 15,
    line: 1.2,
    weight: on ? 'semibold' : 'regular',
    ink: on ? tokens.colorInkOnDark : tokens.colorInk,
    style: styles.chipWords,
  } as const;
  const sides = on ? 2 * CHIP_ON_SIDE + mark + CHIP_GAP : 2 * (CHIP_SIDE + 1);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        on && [styles.chipOn, jewelFill(allergy ? 'ruby' : 'violet')],
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={words}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      {on && <KitMark name="tick" size={mark} ink={tokens.colorInkOnDark} weight={2.8} />}
      {stacked ? (
        <WholeLine {...look} accessible={false} room={Math.max(0, row - sides)}>
          {words}
        </WholeLine>
      ) : (
        <PillWords {...look}>{words}</PillWords>
      )}
    </Pressable>
  );
}

const CHIP_SIDE = 14;
const CHIP_ON_SIDE = 12;
const CHIP_GAP = 6;

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  card: { paddingTop: 13, paddingHorizontal: 15, paddingBottom: 17 },
  cardOfRows: { paddingBottom: 5 },
  heading: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
    paddingLeft: 3,
  },
  wraps: { flexWrap: 'wrap' },
  headingWords: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
  },
  headingTitle: { flexGrow: 1, flexShrink: 1 },
  headingWhole: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
  fields: { gap: 20, paddingTop: 15 },
  fieldsPad: { gap: 18 },
  verbArea: {
    minHeight: Platform.OS === 'android' ? 48 : 44,
    minWidth: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  verb: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 18,
  },
  /** The width of its widest words, at no height. */
  verbRoom: { height: 0, overflow: 'hidden', paddingHorizontal: 16 },
  verbOff: { backgroundColor: tokens.colorNeutralFill },
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 13,
    paddingRight: 11,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  chip: {
    minHeight: 36,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: CHIP_GAP,
    paddingVertical: 6,
    paddingHorizontal: CHIP_SIDE,
    borderWidth: 1,
    borderColor: QUIET,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { paddingHorizontal: CHIP_ON_SIDE, paddingVertical: 7, borderWidth: 0 },
  chipWords: { flexShrink: 1 },
});
