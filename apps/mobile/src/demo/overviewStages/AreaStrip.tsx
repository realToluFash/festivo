import { useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { tokens } from '../../theme/tokens.ts';
import { areaTrack } from '../events/EventFrame.tsx';
import { AREAS, type AreaKey, areaOf } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { BarWords, Mark, type StageGlyph } from './StageMarks.tsx';
import { BOARD } from './overviewStagesTokens.ts';

const STRIP_GLYPH: Partial<Record<AreaKey, StageGlyph>> = { seating: 'seat', messages: 'request' };

/** Enough of the next area to show that there is one. */
const PAST_CHOSEN = 130;

/** The app's bar of areas on an upright iPad: one strip that scrolls, with no arrow. */
export function AreaStrip({
  chosen,
  without,
  only = AREAS,
  word = (area) => AREA_WORDS[area],
  onArea,
  testID,
}: {
  chosen: AreaKey;
  without?: AreaKey | undefined;
  /** The areas a reader has, where that is not every one. */
  only?: readonly AreaKey[];
  word?: (area: AreaKey) => string;
  onArea: (area: AreaKey) => void;
  testID: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const seen = useRef({ room: 0, end: 0 });
  const bringChosen = (part: Partial<typeof seen.current>) => {
    Object.assign(seen.current, part);
    const { room, end } = seen.current;
    if (room > 0 && end > room) scroll.current?.scrollTo({ x: end - room, animated: false });
  };

  return (
    <View style={styles.strip}>
      <ScrollView
        ref={scroll}
        onLayout={({ nativeEvent }) => bringChosen({ room: nativeEvent.layout.width })}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripRow}
        accessibilityRole="tablist"
      >
        {only
          .filter((area) => area !== without)
          .map((area) => {
            const on = area === chosen;
            const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;

            return (
              <Pressable
                key={area}
                onLayout={
                  on
                    ? ({ nativeEvent: { layout } }) =>
                        bringChosen({ end: layout.x + layout.width + PAST_CHOSEN })
                    : undefined
                }
                onPress={() => onArea(areaOf(area) ?? chosen)}
                style={[areaTrack.tab, on && styles.stripOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={word(area)}
                testID={`${testID}.${area}`}
              >
                <Mark name={STRIP_GLYPH[area] ?? AREA_GLYPH[area]} size={18} ink={ink} />
                <BarWords size={15} weight="semibold" ink={ink}>
                  {word(area)}
                </BarWords>
              </Pressable>
            );
          })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: tokens.space5xl,
    marginBottom: tokens.spaceSm,
    padding: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: BOARD.colorTrackStrip,
    overflow: 'hidden',
  },
  stripRow: { alignItems: 'center', gap: tokens.spaceHair },
  stripOn: { backgroundColor: tokens.colorCard, boxShadow: BOARD.shadowChosen },
});
