import { type ComponentProps, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  LINE_SIZE,
  TAB_SIZE,
  UNTIL_SIZE,
  bandTextMax,
  footRoom,
  tabLabelSize,
  tabSlot,
} from '../layout/undoBand.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { WholeWords, useMeasuredAt } from './Title.tsx';

const BAND_PAD = tokens.spaceMd;
const BAND_GAP = tokens.spaceSm;
export const TAB_GAP = 4;
export const TAB_PAD = tokens.spaceSm;
const GLYPH = 16;
const GLYPH_MOST = 2;

const unseen = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  accessible: false,
} as const;

/** A text at its size × the text size, its words wrapping whole, hidden until fitted to `room` (sc-92315). */
function BandWords({
  size,
  scale,
  ...rest
}: Omit<ComponentProps<typeof WholeWords>, 'start' | 'breakAfterHyphens'> & { scale: number }) {
  return <WholeWords size={size} start={size * scale} breakAfterHyphens {...rest} />;
}

/** The tallest band shown since the screen opened, kept as room at the list's foot so the band going pulls nothing down. */
export function useBandFoot() {
  const [foot, setFoot] = useState(0);
  const onBand = useCallback((height: number) => setFoot((kept) => footRoom(kept, height)), []);
  const space = <View style={{ height: foot }} {...unseen} />;

  return { space, onBand };
}

/** From the seventh step, the Undo line in its own band at the foot of the pane it acts on (sc-126439): its words across the band's full width, Undo on its own row under them. */
export function UndoBand({
  line,
  until,
  kept,
  scale,
  room,
  onUndo,
  onHeight,
}: {
  line: string;
  /** "Undo until {time}", as said. */
  until: string;
  kept: boolean;
  scale: number;
  /** The pane's height, from the safe top to the tabs. */
  room: number;
  onUndo: () => void;
  onHeight: (height: number) => void;
}) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const [undoRow, setUndoRow] = useState(0);
  const glyph = Math.round(GLYPH * Math.min(scale, GLYPH_MOST));
  const most = bandTextMax(room, undoRow, BAND_PAD * 2 + BAND_GAP);

  return (
    <View
      style={styles.band}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      testID="floor.undo"
    >
      <ScrollView
        style={most > 0 && { maxHeight: most }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        testID="floor.undo.words"
      >
        <BandWords size={LINE_SIZE} scale={scale} room={width} weight="semibold">
          {line}
        </BandWords>
        <BandWords
          size={UNTIL_SIZE}
          scale={scale}
          room={width}
          weight="medium"
          style={styles.secondary}
        >
          {until}
        </BandWords>
        {kept && (
          <BandWords size={UNTIL_SIZE} scale={scale} room={width} weight="semibold">
            {t('service.waitingToSend')}
          </BandWords>
        )}
      </ScrollView>
      <Pressable
        onPress={onUndo}
        onLayout={(e) => setUndoRow(e.nativeEvent.layout.height)}
        accessibilityRole="button"
        accessibilityLabel={t('service.floor.undoLine', { line })}
        style={({ pressed }) => [styles.undoRow, pressed && styles.pressed]}
        testID="floor.undo.press"
      >
        <Glyph name="undo" size={glyph} ink={tokens.colorAccentText} />
        <View style={styles.grow}>
          <BandWords
            size={LINE_SIZE}
            scale={scale}
            room={Math.max(0, width - glyph - BAND_GAP)}
            weight="semibold"
            style={styles.accent}
          >
            {t('service.floor.undo')}
          </BandWords>
        </View>
      </Pressable>
    </View>
  );
}

/** The one size the service's tab labels draw at, every label whole on one line: the chosen size while the widest fits its tab, else the largest at which it does, never under 15; undefined until the labels and the bar are measured, when the labels are not drawn (sc-126439). */
export function useTabLabels(labels: readonly string[], scale: number, bar: number) {
  const { widths, measure } = useMeasuredAt(TAB_SIZE * scale, labels, undefined, 'bold');
  const slot = tabSlot(bar, labels.length, TAB_GAP, TAB_PAD);
  const measured = widths.every((width) => width != null);
  const size =
    slot > 0 && measured ? tabLabelSize(scale, Math.max(...(widths as number[])), slot) : undefined;

  return { size, measure };
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  band: {
    gap: BAND_GAP,
    paddingVertical: BAND_PAD,
    paddingHorizontal: tokens.spaceXl,
    backgroundColor: tokens.colorInset,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  undoRow: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: BAND_GAP,
  },
});
