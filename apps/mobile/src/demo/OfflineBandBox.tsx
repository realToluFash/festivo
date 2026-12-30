import { type ComponentProps, type ReactNode, useState } from 'react';
import {
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import { Glyph } from '../components/Glyph.tsx';
import { MeasuredWords } from '../components/Title.tsx';
import { tokens } from '../theme/tokens.ts';
import { BAND_WORDS, type BandFit, bandFit, bandPieces } from './bandFit.ts';
import { Grown, Words } from './overviewStages/StageMarks.tsx';
import { JEWELS } from './overviewStages/overviewStagesTokens.ts';
import { Pressable } from './pressedRow.tsx';
import { WholeLine } from './WholeLine.tsx';

const { size, line, gap } = BAND_WORDS;
const PILL_LINE = 1.4;
const UNMEASURED: BandFit = { place: 'line', whole: true, status: true, pillWraps: false };

const LOOK = { size, line, weight: 'semibold', ink: tokens.colorInkOnDark, figures: true } as const;

function useWidths(texts: readonly string[]) {
  const { fontScale } = useWindowDimensions();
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
  retry,
  start,
  end,
  pillPadding,
  least,
  style,
  drawn: drawnStates = false,
  onFitted,
  onRetry,
  testID,
}: {
  words: string;
  retry: string;
  start: number;
  end: number;
  pillPadding: number;
  least: number;
  style: StyleProp<ViewStyle>;
  /** Try again pressed and in focus as the Events boards draw them; faded, and with the platform's own ring, otherwise. */
  drawn?: boolean;
  onFitted?: (tall: number) => void;
  onRetry: () => void;
  testID: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [band, setBand] = useState(0);
  const [focused, setFocused] = useState(false);
  const [pressing, setPressing] = useState(false);
  const pieces = bandPieces(words);
  const { whole, status, update } = pieces;
  const { anew, widthOf, onWidth, texts } = useWidths([whole, status, update, retry]);
  const mark = Math.round(BAND_WORDS.mark * fontScale);
  const measured = [whole, status, update, retry].map(widthOf);
  const [wide, statusWide, updateWide, retryWide] = measured;
  const known = band > 0 && measured.every((width) => width != null);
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
  const drawn = size * line * fontScale;
  const pill = Math.max(BAND_WORDS.pill, drawn * PILL_LINE);
  const target = Math.max(tokens.sizeHit, pill);
  const middle = Math.max(least / 2, pill / 2 + tokens.spaceXxs);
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
          onWidth={onWidth}
        />
        <View
          key={known ? 'fitted' : 'unmeasured'}
          onLayout={({ nativeEvent }) => {
            if (known) onFitted?.(Math.max(least, nativeEvent.layout.height));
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
            style={!under && [styles.beside, { paddingVertical: middle - drawn / 2 }]}
            accessible
            accessibilityLabel={words}
          >
            {under ? (
              <UnderWords {...{ fit, whole, status, update, room, glyph }} />
            ) : (
              <View style={styles.marked}>
                {glyph}
                <View style={styles.grow}>
                  {fit.place === 'line' ? (
                    <Words {...LOOK}>{whole}</Words>
                  ) : (
                    <>
                      <Words {...LOOK}>{status}</Words>
                      <Words {...LOOK}>{update}</Words>
                    </>
                  )}
                </View>
              </View>
            )}
          </View>
          <Pressable
            onPress={onRetry}
            style={({ pressed }) => [
              styles.target,
              under ? styles.targetUnder : { marginTop: middle - target / 2 },
              pressed && !drawnStates && styles.pressed,
            ]}
            onPressIn={() => setPressing(true)}
            onPressOut={() => setPressing(false)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityRole="button"
            accessibilityLabel={retry}
            testID={`${testID}.retry`}
          >
            <View
              style={[
                styles.pill,
                { minHeight: pill, paddingHorizontal: pillPadding },
                drawnStates && pressing && styles.pillPressed,
                drawnStates && focused && styles.pillFocused,
              ]}
            >
              {fit.pillWraps ? (
                <WholeLine
                  size={size}
                  weight="semibold"
                  ink={JEWELS.topaz[0]}
                  room={room - pillPadding * 2}
                  accessible={false}
                  centred
                >
                  {retry}
                </WholeLine>
              ) : (
                <Words size={size} weight="semibold" ink={JEWELS.topaz[0]} numberOfLines={1}>
                  {retry}
                </Words>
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
}: {
  fit: BandFit;
  whole: string;
  status: string;
  update: string;
  room: number;
  glyph: ReactNode;
}) {
  const [first = '', ...rest] = status.split(' ');
  const beside = fit.whole ? whole : fit.status ? status : first;
  const next = fit.whole ? [] : [fit.status ? '' : rest.join(' '), update];

  return (
    <>
      <View style={styles.marked}>
        {glyph}
        <Words {...LOOK}>{beside}</Words>
      </View>
      {next
        .filter((words) => words !== '')
        .map((words) => (
          <WholeLine key={words} {...LOOK} room={room} accessible={false}>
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
