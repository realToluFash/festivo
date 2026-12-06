import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, type TextStyle, View } from 'react-native';

import { piecesIn } from '../layout/textSize.ts';
import {
  LINE_SIZE,
  TAB_SIZE,
  UNTIL_SIZE,
  bandTextMax,
  footRoom,
  tabLabelSize,
  tabSlot,
  wholeSize,
} from '../layout/undoBand.ts';
import type { WeightName } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { Text } from './Text.tsx';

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

/** Lays its lines out unseen at `size`, unbounded, so the width it reports is its widest line. */
function Probe({
  lines,
  size,
  weight,
  onWidth,
}: {
  lines: string;
  size: number;
  weight: WeightName;
  onWidth: (width: number) => void;
}) {
  return (
    <View style={styles.probe} {...unseen}>
      <Text
        size={size}
        weight={weight}
        allowFontScaling={false}
        style={styles.probeText}
        onLayout={(e) => onWidth(Math.ceil(e.nativeEvent.layout.width))}
      >
        {lines}
      </Text>
    </View>
  );
}

/** A text at its size × the text size, its words wrapping whole; a word too wide alone steps the text down to the largest size at which it fits, never under `size` (sc-92315). */
function WholeText({
  words,
  size,
  scale,
  room,
  weight,
  style,
}: {
  words: string;
  size: number;
  scale: number;
  room: number;
  weight: WeightName;
  style?: TextStyle;
}) {
  const [widest, setWidest] = useState(0);

  return (
    <View>
      <Probe
        lines={piecesIn([words], Platform.OS).join('\n')}
        size={size * scale}
        weight={weight}
        onWidth={setWidest}
      />
      <Text
        size={wholeSize(size, scale, widest, room)}
        weight={weight}
        allowFontScaling={false}
        style={style}
      >
        {words}
      </Text>
    </View>
  );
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
        <WholeText words={line} size={LINE_SIZE} scale={scale} room={width} weight="semibold" />
        <WholeText
          words={until}
          size={UNTIL_SIZE}
          scale={scale}
          room={width}
          weight="medium"
          style={styles.secondary}
        />
        {kept && (
          <WholeText
            words={t('service.waitingToSend')}
            size={UNTIL_SIZE}
            scale={scale}
            room={width}
            weight="semibold"
          />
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
          <WholeText
            words={t('service.floor.undo')}
            size={LINE_SIZE}
            scale={scale}
            room={Math.max(0, width - glyph - BAND_GAP)}
            weight="semibold"
            style={styles.accent}
          />
        </View>
      </Pressable>
    </View>
  );
}

/** The one size the service's tab labels draw at, every label whole on one line: the chosen size while the widest fits its tab, else the largest at which it does, never under 15 (sc-126439). */
export function useTabLabels(labels: readonly string[], scale: number) {
  const [bar, setBar] = useState(0);
  const [widest, setWidest] = useState(0);
  const size = tabLabelSize(scale, widest, tabSlot(bar, labels.length, TAB_GAP, TAB_PAD));
  const probe = (
    <Probe lines={labels.join('\n')} size={TAB_SIZE * scale} weight="bold" onWidth={setWidest} />
  );

  return { size, probe, onBar: setBar };
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', top: 0, left: 0, width: 4000, opacity: 0 },
  probeText: { alignSelf: 'flex-start' },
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
