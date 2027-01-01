import { type Ref, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { TitleCap } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { across } from '../todayHome/homeWash.ts';
import { DotKept } from './DotKept.tsx';
import { AtFirstLine, Words } from './StageMarks.tsx';
import type { StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';

const TILE = 24;

/** The event's name and where it stands, whole at the reader's own text size: side by side where both fit, one under the other where they do not. It is laid out before it is seen, so the page knows how tall it is, and is never heard, as the cover has said the same. */
export function StageLine({
  event,
  seen,
  onTall,
  ref,
}: {
  event: StageSample;
  seen: boolean;
  onTall: (tall: number) => void;
  ref: Ref<ViewInstance>;
}) {
  const [room, setRoom] = useState(0);
  const [beside, setBeside] = useState(false);
  const facts = event.pills.slice(0, event.stage === 'day' ? 1 : 2).map((pill) => pill.word);

  return (
    <TitleCap.Provider value={null}>
      <View
        ref={ref}
        collapsable={false}
        style={[styles.line, beside && styles.centred, !seen && styles.unseen]}
        pointerEvents={seen ? 'auto' : 'none'}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => onTall(nativeEvent.layout.height)}
        testID="demo.overviewStages.line"
      >
        <AtFirstLine on={!beside} words={15} mark={TILE}>
          <View
            style={[styles.tile, event.cover != null && across([event.cover[0], event.cover[2]])]}
          />
        </AtFirstLine>
        <View
          style={styles.words}
          onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
          testID="demo.overviewStages.line.words"
        >
          <Words size={15} weight="bold" style={styles.name}>
            {event.name}
          </Words>
          <View
            style={styles.status}
            onLayout={({ nativeEvent }) => setBeside(nativeEvent.layout.x > 0)}
            testID="demo.overviewStages.line.status"
          >
            <DotKept
              facts={facts}
              room={room}
              size={13}
              weight="medium"
              ink={tokens.colorInkSecondary}
            />
          </View>
        </View>
      </View>
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceSm,
    paddingBottom: 9,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: BOARD.colorPage,
  },
  centred: { alignItems: 'center' },
  unseen: { opacity: 0 },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: tokens.radiusSmall,
    backgroundColor: tokens.coverParty,
    backgroundImage: BOARD.coverMark,
  },
  words: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceMd,
    rowGap: 1,
  },
  // One that shrinks as well as grows counts as no width at all, and the status is never sent under it.
  name: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
  status: { maxWidth: '100%' },
});
