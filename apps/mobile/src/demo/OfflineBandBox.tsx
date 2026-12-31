import { type ComponentProps, type ReactNode, type Ref, useState } from 'react';
import {
  ActivityIndicator,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import { Glyph } from '../components/Glyph.tsx';
import { MeasuredWords } from '../components/Title.tsx';
import { tokens } from '../theme/tokens.ts';
import { BAND_WORDS, type BandFit, bandFit, bandHeights, bandPieces, bandRows } from './bandFit.ts';
import { Grown, Words } from './overviewStages/StageMarks.tsx';
import { JEWELS } from './overviewStages/overviewStagesTokens.ts';
import { Pressable } from './pressedRow.tsx';
import { WholeLine } from './WholeLine.tsx';

const { size, line, gap } = BAND_WORDS;
const UNMEASURED: BandFit = { place: 'line', whole: true, status: true, pillWraps: false };

const LOOK = { size, line, weight: 'semibold', ink: tokens.colorInkOnDark, figures: true } as const;

function useWidths(texts: readonly string[], most = Infinity) {
  const fontScale = Math.min(useWindowDimensions().fontScale, most);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const keyOf = (text: string) => `${fontScale}|${text}`;

  return {
    // A phone may lay the words out at another size before the page is told of it: they are drawn anew once it is, and measured under it.
    anew: fontScale,
    widthOf: (text: string) => (text === '' ? 0 : widths[keyOf(text)]),
    onWidth: (text: string, width: number) =>
      setWidths((last) => (last[keyOf(text)] === width ? last : { ...last, [keyOf(text)]: width })),
    texts: texts.filter((text) => text !== ''),
  };
}

/** The offline band of the demos' frames: its words are never cut, and Try again goes under them where it leaves them too little room. */
export function OfflineBandBox({
  words,
  later = '',
  retry,
  start,
  end,
  pillPadding,
  least,
  style,
  drawn: drawnStates = false,
  most,
  busy = false,
  statusRef,
  retryRef,
  held,
  onFitted,
  onRetry,
  testID,
}: {
  words: string;
  /** What it may come to say in their place, measured from the start: words not yet measured draw Try again anew, and focus on it is lost. */
  later?: string | undefined;
  retry: string;
  start: number;
  end: number;
  pillPadding: number;
  least: number;
  style: StyleProp<ViewStyle>;
  /** Try again pressed and in focus as the Events boards draw them; faded, and with the platform's own ring, otherwise. */
  drawn?: boolean;
  /** The most its words grow by, in a page whose own words stop there. */
  most?: number | undefined;
  /** A try is out: Try again turns in place of its words, as wide as they are, and another press waits for the answer. */
  busy?: boolean;
  statusRef?: Ref<ViewInstance> | undefined;
  retryRef?: Ref<ViewInstance> | undefined;
  /** How a page that scrolls keeps a press off Try again while its edge cuts it. */
  held?: Pick<PressableProps, 'onLayout' | 'onFocus' | 'onBlur' | 'pointerEvents'> | undefined;
  onFitted?: (tall: number, rows: number) => void;
  onRetry: () => void;
  testID: string;
}) {
  const fontScale = Math.min(useWindowDimensions().fontScale, most ?? Infinity);
  const [band, setBand] = useState(0);
  const [focused, setFocused] = useState(false);
  const [pressing, setPressing] = useState(false);
  const pieces = bandPieces(words);
  const { whole, status, update } = pieces;
  const next = bandPieces(later);
  const { anew, widthOf, onWidth, texts } = useWidths(
    [whole, status, update, retry, next.whole, next.status, next.update],
    most,
  );
  const look = { ...LOOK, maxFontSizeMultiplier: most };
  const mark = Math.round(BAND_WORDS.mark * fontScale);
  const [wide, statusWide, updateWide, retryWide] = [whole, status, update, retry].map(widthOf);
  const known = band > 0 && texts.every((text) => widthOf(text) != null);
  const fit = known
    ? bandFit({
        band,
        start,
        end,
        mark,
        pillPadding,
        retry: retryWide ?? 0,
        widths: { whole: wide ?? 0, status: statusWide ?? 0, update: updateWide ?? 0 },
      })
    : UNMEASURED;
  const under = fit.place === 'under';
  const { drawn, pill, middle } = bandHeights(fontScale, least);
  const target = Math.max(tokens.sizeHit, pill);
  const room = band - start * 2;
  const glyph = (
    <View style={{ marginTop: (drawn - mark) / 2 }}>
      <Glyph name="wifiOff" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
    </View>
  );

  return (
    <Grown.Provider value={1}>
      <View
        style={[style, { minHeight: least }]}
        onLayout={(event) => setBand(event.nativeEvent.layout.width)}
        testID={testID}
      >
        <MeasuredWords
          key={anew}
          words={texts}
          size={size}
          weight="semibold"
          style={styles.figures}
          maxFontSizeMultiplier={most}
          onWidth={onWidth}
        />
        <View
          key={known ? 'fitted' : 'unmeasured'}
          onLayout={({ nativeEvent }) => {
            if (known) onFitted?.(Math.max(least, nativeEvent.layout.height), bandRows(fit));
          }}
          style={[
            under
              ? {
                  paddingHorizontal: start,
                  paddingTop: tokens.spaceMd,
                  paddingBottom: tokens.spaceSm,
                }
              : [styles.row, { paddingLeft: start, paddingRight: end }],
            !known && styles.unmeasured,
          ]}
        >
          <View
            ref={statusRef}
            style={!under && [styles.beside, { paddingVertical: middle - drawn / 2 }]}
            accessible
            accessibilityLabel={words}
          >
            {under ? (
              <UnderWords {...{ fit, whole, status, update, room, glyph, most }} />
            ) : (
              <View style={styles.marked}>
                {glyph}
                <View style={styles.grow}>
                  {fit.place === 'line' ? (
                    <Words {...look}>{whole}</Words>
                  ) : (
                    <>
                      <Words {...look}>{status}</Words>
                      <Words {...look}>{update}</Words>
                    </>
                  )}
                </View>
              </View>
            )}
          </View>
          <Pressable
            ref={retryRef}
            onPress={busy ? undefined : onRetry}
            onLayout={held?.onLayout}
            pointerEvents={held?.pointerEvents}
            style={({ pressed }) => [
              styles.target,
              under ? styles.targetUnder : { marginTop: middle - target / 2 },
              pressed && !drawnStates && !busy && styles.pressed,
            ]}
            onPressIn={() => setPressing(true)}
            onPressOut={() => setPressing(false)}
            onFocus={(event) => {
              setFocused(true);
              held?.onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              held?.onBlur?.(event);
            }}
            accessibilityRole="button"
            accessibilityLabel={retry}
            accessibilityState={{ busy }}
            testID={`${testID}.retry`}
          >
            <View
              style={[
                styles.pill,
                { minHeight: pill, paddingHorizontal: pillPadding },
                drawnStates && pressing && !busy && styles.pillPressed,
                drawnStates && focused && styles.pillFocused,
              ]}
            >
              <View style={busy && styles.unseen}>
                {fit.pillWraps ? (
                  <WholeLine
                    size={size}
                    weight="semibold"
                    ink={JEWELS.topaz[0]}
                    room={room - pillPadding * 2}
                    accessible={false}
                    centred
                    most={most}
                  >
                    {retry}
                  </WholeLine>
                ) : (
                  <Words
                    size={size}
                    weight="semibold"
                    ink={JEWELS.topaz[0]}
                    maxFontSizeMultiplier={most}
                    numberOfLines={1}
                  >
                    {retry}
                  </Words>
                )}
              </View>
              {busy && (
                <View style={styles.turning} pointerEvents="none" testID={`${testID}.turning`}>
                  <ActivityIndicator
                    color={JEWELS.topaz[0]}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                </View>
              )}
            </View>
          </Pressable>
        </View>
      </View>
    </Grown.Provider>
  );
}

function UnderWords({
  fit,
  whole,
  status,
  update,
  room,
  glyph,
  most,
}: {
  fit: BandFit;
  whole: string;
  status: string;
  update: string;
  room: number;
  glyph: ReactNode;
  most: number | undefined;
}) {
  const [first = '', ...rest] = status.split(' ');
  const beside = fit.whole ? whole : fit.status ? status : first;
  const next = fit.whole ? [] : [fit.status ? '' : rest.join(' '), update];

  return (
    <>
      <View style={styles.marked}>
        {glyph}
        <Words {...LOOK} maxFontSizeMultiplier={most}>
          {beside}
        </Words>
      </View>
      {next
        .filter((words) => words !== '')
        .map((words) => (
          <WholeLine key={words} {...LOOK} room={room} accessible={false} most={most}>
            {words}
          </WholeLine>
        ))}
    </>
  );
}

/** Words on one line, or broken before their dot where they need two, and whether that is measured yet. */
export function useBrokenAtDot({
  words,
  ...look
}: Omit<ComponentProps<typeof Words>, 'children' | 'size' | 'style'> & { words: string }): {
  fitted: boolean;
  drawn: ReactNode;
} {
  const [room, setRoom] = useState(0);
  const { whole, status, update } = bandPieces(words);
  const { anew, widthOf, onWidth, texts } = useWidths([whole]);
  const wide = widthOf(whole);
  const fitted = update === '' || (room > 0 && wide != null);
  const broken = update !== '' && room > 0 && wide != null && Math.ceil(wide) > room;

  return {
    fitted,
    drawn: (
      <View style={styles.grow} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
        <MeasuredWords
          key={anew}
          words={texts}
          size={size}
          weight="semibold"
          style={styles.figures}
          maxFontSizeMultiplier={look.maxFontSizeMultiplier}
          onWidth={onWidth}
        />
        {(broken ? [status, update] : [whole]).map((part) => (
          <Words key={part} {...LOOK} {...look}>
            {part}
          </Words>
        ))}
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  figures: { fontVariant: ['tabular-nums'] },
  unmeasured: { opacity: 0 },
  unseen: { opacity: 0 },
  turning: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap },
  beside: { flex: 1, minWidth: 0 },
  marked: { flexDirection: 'row', alignItems: 'flex-start', gap },
  target: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  targetUnder: { alignSelf: 'flex-start', maxWidth: '100%', marginTop: tokens.spaceXxs },
  pill: {
    justifyContent: 'center',
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorCard,
  },
  pillPressed: { backgroundColor: '#F3E3DC', boxShadow: 'inset 0 0 0 1.5px rgba(168,58,6,0.45)' },
  pillFocused: { boxShadow: '0 0 0 2px #1C1915, 0 0 0 4px #FFFFFF' },
});
