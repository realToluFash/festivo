import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { tokens } from '../../theme/tokens.ts';
import { type AreaBadge, areaTrack } from '../events/EventFrame.tsx';
import { AREAS, type AreaKey, areaOf } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { BarWords, Mark, type StageGlyph } from './StageMarks.tsx';
import { BOARD } from './overviewStagesTokens.ts';

const STRIP_GLYPH: Partial<Record<AreaKey, StageGlyph>> = { seating: 'seat', messages: 'request' };

/** The app's bar of areas on an upright iPad: one strip that scrolls, with no arrow. */
export function AreaStrip({
  chosen,
  without,
  word = (area) => AREA_WORDS[area],
  badge = null,
  onArea,
  testID,
}: {
  chosen: AreaKey;
  without?: AreaKey | undefined;
  word?: (area: AreaKey) => string;
  badge?: AreaBadge | null;
  onArea: (area: AreaKey) => void;
  testID: string;
}) {
  return (
    <View style={styles.strip}>
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripRow}
        accessibilityRole="tablist"
      >
        {AREAS.filter((area) => area !== without).map((area) => {
          const on = area === chosen;
          const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;
          const counted = area === 'messages' ? badge : null;

          return (
            <Pressable
              key={area}
              onPress={() => onArea(areaOf(area) ?? chosen)}
              style={[areaTrack.tab, on && styles.stripOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={counted?.name ?? word(area)}
              testID={`${testID}.${area}`}
            >
              <Mark name={STRIP_GLYPH[area] ?? AREA_GLYPH[area]} size={18} ink={ink} />
              <BarWords size={15} weight="semibold" ink={ink}>
                {word(area)}
              </BarWords>
              {counted != null && (
                <BarWords size={14} weight="semibold" ink={ink} figures>
                  {`· ${counted.words}`}
                </BarWords>
              )}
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
