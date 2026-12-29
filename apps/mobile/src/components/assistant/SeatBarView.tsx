import { StyleSheet, View } from 'react-native';

import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Pill } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { SEAT_SMALL_LINE_HEIGHT, SEAT_SMALL_TEXT_SIZE } from './SeatRowHeading.tsx';

export type SeatBarPlace = { inPage: true } | { bottom: number; side: number };

type SeatBarViewProps = SeatBarPlace & {
  title: string;
  line: string;
  review: string;
  onReview: () => void;
  measured?: (height: number) => void;
};

const BAR_TEXT_CAP = 2;

export function SeatBarView(props: SeatBarViewProps) {
  const { title, line, review, onReview, measured } = props;
  const stacked = useAccessibilitySizes();
  const placement =
    'inPage' in props
      ? styles.barInPage
      : [styles.barOver, { bottom: props.bottom, left: props.side, right: props.side }];

  return (
    <View
      style={[styles.bar, stacked && styles.barStacked, placement]}
      onLayout={
        'inPage' in props || measured == null
          ? undefined
          : (event) => measured(Math.ceil(event.nativeEvent.layout.height))
      }
      testID="seat.bar"
    >
      <View style={[styles.barWords, stacked ? styles.barWordsStacked : styles.grow]}>
        <Glyph name="sparkle" size={18} ink={tokens.colorAccentText} weight={2} />
        <View style={styles.grow}>
          <Text size={15} weight="semibold" maxFontSizeMultiplier={BAR_TEXT_CAP} style={styles.ink}>
            {title}
          </Text>
          <Text
            size={SEAT_SMALL_TEXT_SIZE}
            weight="medium"
            maxFontSizeMultiplier={BAR_TEXT_CAP}
            style={styles.line}
          >
            {line}
          </Text>
        </View>
      </View>
      <Pill
        label={review}
        kind="secondary"
        full={stacked}
        grows={stacked}
        height={tokens.sizeHit}
        onPress={onReview}
        testID="seat.review"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  line: { lineHeight: SEAT_SMALL_LINE_HEIGHT, color: tokens.colorInkSecondary },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  barOver: {
    position: 'absolute',
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  barInPage: { alignSelf: 'stretch' },
  barStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingRight: tokens.spaceXl,
    paddingVertical: tokens.spaceMd,
  },
  barWords: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  barWordsStacked: { alignItems: 'flex-start' },
});
