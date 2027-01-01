import { useCallback, useState } from 'react';
import {
  type LayoutChangeEvent,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextStyle,
  View,
} from 'react-native';

import { Text } from '../../components/Text.tsx';
import { FLAG_GAP, FLAG_MARK } from '../../layout/sheetFlag.ts';
import { LABEL_LINE, titleSize } from '../../layout/textSize.ts';
import type { WeightName } from '../../theme/fonts.ts';
import { tokens } from '../../theme/tokens.ts';
import { wordsOf } from '../nextTray/wordBreaks.ts';
import { Glyph } from '../queue/QueueParts.tsx';
import { PATHS } from '../service/HowItsGoingParts.tsx';
import {
  LINE_SIZE,
  type ServiceTab,
  TAB_SIZE,
  TAB_WORDS,
  type TabLanguage,
  UNTIL_SIZE,
  bandTextMax,
  footRoom,
  tabLabelSize,
  tabPad,
  tabSlot,
  wholeSize,
} from './undoDockRules.ts';
import { FLAG_SIZE, TITLE_SIZE, flagRoom, wholeTitleSize } from './wholeWordsRules.ts';

const FLAG_PATHS = ['M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z', 'M4 22v-7'];

const BAND_PAD = tokens.spaceMd;
const BAND_GAP = tokens.spaceSm;
const TAB_GAP = 4;
const TAB_PAD = tokens.spaceSm;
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
export function WholeText({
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
  style?: TextStyle | readonly TextStyle[];
}) {
  const [widest, setWidest] = useState(0);
  const drawn = wholeSize(size, scale, widest, room);

  return (
    <View>
      <Probe
        lines={wordsOf(words, Platform.OS)}
        size={size * scale}
        weight={weight}
        onWidth={setWidest}
      />
      <Text size={drawn} weight={weight} allowFontScaling={false} style={style}>
        {words}
      </Text>
    </View>
  );
}

/** One flag: main's mark centred on its first line, then its words at the font's own line height as main's, which grow the full amount and step down alone as a seat's texts do, measured against the line less the mark and its gap (sc-142320). */
export function WholeFlag({
  flag,
  scale,
  line,
  testID,
}: {
  flag: string;
  scale: number;
  line: number;
  testID?: string;
}) {
  const [widest, setWidest] = useState(0);
  const [first, setFirst] = useState<number | null>(null);
  const drawn = wholeSize(FLAG_SIZE, scale, widest, flagRoom(line, Platform.OS, PixelRatio.get()));
  const height = first ?? Math.ceil(drawn * LABEL_LINE);

  return (
    <View style={styles.flag} testID={testID}>
      <View style={[styles.flagMark, { height }]} {...unseen}>
        <Glyph paths={FLAG_PATHS} ink={tokens.colorBrokenText} side={FLAG_MARK} />
      </View>
      <View style={styles.flagWords}>
        <Probe
          lines={wordsOf(flag, Platform.OS)}
          size={FLAG_SIZE * scale}
          weight="semibold"
          onWidth={setWidest}
        />
        <Text
          size={drawn}
          weight="semibold"
          allowFontScaling={false}
          style={styles.flagText}
          onTextLayout={(e) => setFirst(e.nativeEvent.lines[0]?.height ?? null)}
        >
          {flag}
        </Text>
      </View>
    </View>
  );
}

/** A screen's title at iOS's Title 1 for the text size, on one line while its widest word fits, stepping down until it does, never under 30 (sc-13496, sc-135108). */
export function WholeTitle({
  words,
  scale,
  room,
  testID,
}: {
  words: string;
  scale: number;
  room: number;
  testID?: string;
}) {
  const [widest, setWidest] = useState(0);
  const start = titleSize(TITLE_SIZE, scale);

  return (
    <View>
      <Probe lines={wordsOf(words, Platform.OS)} size={start} weight="bold" onWidth={setWidest} />
      <Text
        size={wholeTitleSize(scale, widest, room)}
        weight="bold"
        allowFontScaling={false}
        accessibilityRole="header"
        testID={testID}
      >
        {words}
      </Text>
    </View>
  );
}

/** The tallest band shown since the screen opened, kept as room at the list's foot. */
export function useFoot() {
  const [foot, setFoot] = useState(0);
  const onBand = useCallback((height: number) => setFoot((kept) => footRoom(kept, height)), []);

  return { foot, onBand };
}

/** The Undo line docked at the foot of its pane (sc-126439): its words across the band's full width, Undo on its own row under them. */
export function DockedUndo({
  line,
  until,
  kept,
  scale,
  room,
  onUndo,
  onHeight,
  testID,
}: {
  line: string;
  until: string;
  kept: boolean;
  scale: number;
  /** The pane's height, from the safe top to the tabs. */
  room: number;
  onUndo: () => void;
  onHeight: (height: number) => void;
  testID: string;
}) {
  const [width, setWidth] = useState(0);
  const [undoRow, setUndoRow] = useState(0);
  const glyph = Math.round(GLYPH * Math.min(scale, GLYPH_MOST));
  const most = bandTextMax(room, undoRow, BAND_PAD * 2 + BAND_GAP);

  return (
    <View
      style={styles.band}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      testID={testID}
    >
      <ScrollView
        style={most > 0 && { maxHeight: most }}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        testID={`${testID}.words`}
      >
        <WholeText words={line} size={LINE_SIZE} scale={scale} room={width} weight="semibold" />
        <WholeText
          words={`Undo until ${until}`}
          size={UNTIL_SIZE}
          scale={scale}
          room={width}
          weight="medium"
          style={styles.secondary}
        />
        {kept && (
          <WholeText
            words="Waiting to send"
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
        accessibilityLabel={`Undo ${line}`}
        style={({ pressed }) => [styles.undoRow, pressed && styles.pressed]}
        testID={`${testID}.press`}
      >
        <Glyph paths={PATHS.sentBack} ink={tokens.colorAccentText} side={glyph} />
        <View style={styles.grow}>
          <WholeText
            words="Undo"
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

/** The service's tabs with every label whole on one line: at the chosen size while the widest fits its tab, else all at the largest size at which it does, never under 15 (sc-126439). */
export function FitTabBar({
  tabs,
  current,
  onPick,
  bottom,
  scale,
  language,
}: {
  tabs: readonly ServiceTab[];
  current: ServiceTab;
  onPick: (tab: ServiceTab) => void;
  bottom: number;
  scale: number;
  language: TabLanguage;
}) {
  const [bar, setBar] = useState(0);
  const [widest, setWidest] = useState(0);
  const words = TAB_WORDS[language];
  const pad = tabPad(widest, bar, tabs.length, TAB_GAP, TAB_PAD);
  const size = tabLabelSize(scale, widest, tabSlot(bar, tabs.length, TAB_GAP, pad));

  return (
    <View
      style={[styles.tabs, { paddingBottom: bottom }]}
      onLayout={(e) => setBar(e.nativeEvent.layout.width - tokens.spaceSm * 2)}
      accessibilityRole="tablist"
    >
      <Probe
        lines={tabs.map((tab) => words[tab]).join('\n')}
        size={TAB_SIZE * scale}
        weight="bold"
        onWidth={setWidest}
      />
      {tabs.map((tab) => {
        const on = current === tab;

        return (
          <Pressable
            key={tab}
            onPress={() => onPick(tab)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, { paddingHorizontal: pad }, on && styles.tabOn]}
            testID={`service.tab.${tab}`}
          >
            <Text
              size={size}
              weight={on ? 'bold' : 'semibold'}
              allowFontScaling={false}
              style={on ? styles.accent : styles.secondary}
            >
              {words[tab]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flag: { flexDirection: 'row', alignItems: 'flex-start', gap: FLAG_GAP },
  flagMark: { justifyContent: 'center' },
  flagWords: { flex: 1, minWidth: 0 },
  flagText: { color: tokens.colorBrokenText },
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
  tabs: {
    flexDirection: 'row',
    gap: TAB_GAP,
    paddingHorizontal: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    backgroundColor: tokens.colorCard,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    paddingVertical: tokens.spaceXs,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: tokens.colorAccentTint },
});
