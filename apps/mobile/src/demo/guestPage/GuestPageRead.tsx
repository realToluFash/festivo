import type { RefObject } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useSpeech } from './GuestPageSpeech.tsx';
import { story } from './guestPageWords.ts';

function Shape({ width, height }: { width: number | `${number}%`; height: number }) {
  return <View style={[styles.shape, { width, height, borderRadius: height / 2 }]} />;
}

const ONE_COLUMN = [[3, 2, 3]] as const;
const TWO_COLUMNS = [
  [3, 2],
  [3, 2],
] as const;

export function LoadingGuest({ upright }: { upright: boolean }) {
  const { t } = useSpeech();
  const words = t('guestNumbers.loading');
  useReadOut(words);

  return (
    <View accessible accessibilityLabel={words} testID="demo.guestPage.loading">
      <View style={styles.who}>
        <View style={[styles.shape, styles.avatar]} />
        <View style={styles.whoWords}>
          <Shape width={176} height={22} />
          <Shape width={96} height={16} />
        </View>
      </View>
      <View style={styles.columns}>
        {(upright ? TWO_COLUMNS : ONE_COLUMN).map((column, at) => (
          <View key={at} style={styles.column}>
            {column.map((rows, card) => (
              <View key={card} style={styles.card}>
                <View style={styles.heading}>
                  <View style={[styles.shape, styles.tile]} />
                  <Shape width={96} height={16} />
                </View>
                {Array.from({ length: rows }, (_, row) => (
                  <View key={row} style={styles.row}>
                    <Shape width="34%" height={14} />
                    <Shape width="40%" height={14} />
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

export function NoGuest({
  gone,
  heading,
  onPress,
  onWay,
}: {
  gone: boolean;
  heading: RefObject<TextHandle | null>;
  onPress: () => void;
  onWay: (event: LayoutChangeEvent) => void;
}) {
  const { t } = useSpeech();
  const disc = useMarkSize(64);
  const mark = useMarkSize(28);
  const title = gone ? t('guestList.notFound') : story(t, 'loadFailed');
  const line = t(gone ? 'guestList.notFoundLine' : 'guestList.loadFailedLine');
  useReadOut(`${title} ${line}`);

  return (
    <View style={styles.none} testID={gone ? 'demo.guestPage.gone' : 'demo.guestPage.failed'}>
      <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2 }]}>
        <Mark name={gone ? 'userX' : 'wifiOff'} size={mark} ink={tokens.colorAccent} weight={2} />
      </View>
      <View style={styles.noneWords}>
        <Words
          ref={heading}
          size={17}
          weight="bold"
          tracking={-0.01}
          accessible
          accessibilityRole="header"
          style={styles.centred}
        >
          {title}
        </Words>
        <Words
          size={15}
          line={1.45}
          ink={tokens.colorInkSecondary}
          accessible
          style={styles.centred}
        >
          {line}
        </Words>
      </View>
      <View onLayout={onWay}>
        <WideButton
          label={t(gone ? 'guestList.backToGuests' : 'frame.tryAgain')}
          kind={gone ? 'tint' : 'main'}
          onPress={onPress}
          testID={gone ? 'demo.guestPage.gone.back' : 'demo.guestPage.failed.retry'}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shape: { backgroundColor: tokens.colorInsetBorder },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  whoWords: { gap: 9 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  columns: { flexDirection: 'row', gap: 25, marginTop: 20 },
  column: { flex: 1, minWidth: 0, gap: 17 },
  card: {
    paddingTop: 13,
    paddingBottom: 7,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  tile: { width: 28, height: 28, borderRadius: 8 },
  row: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  none: { alignItems: 'center', gap: 16, paddingTop: 43, paddingHorizontal: 20 },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  noneWords: { alignItems: 'center', gap: 4, maxWidth: 320 },
  centred: { textAlign: 'center' },
});
