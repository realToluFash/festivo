import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { TitleCap } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { EventMark, unheard } from './HomeParts.tsx';
import type { Panel } from './todayHomeRules.ts';
import type { Speech } from './todayHomeSpeech.ts';
import { foldedWords } from './todayHomeWords.ts';

const CUE = 15;
const CUE_LINES = 2;
/** It stays in sight as the page scrolls, so its words stop at twice their size; the panel it leads back to has them larger. */
const GROWS_TO = 2;

/** Now, once its panel has gone `up`: held under the bar, and a press goes back up to it. Until then it is there unseen, for its height. */
export function HomeFolded({
  up,
  panel,
  now,
  phone,
  speech,
  onTall,
  onPress,
  ref,
}: {
  up: boolean;
  panel: Panel;
  now: Date;
  phone: boolean;
  speech: Speech;
  onTall: (tall: number) => void;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
}) {
  const big = useStacked();
  const mark = useMarkSize(28);
  const { name, cue, end, said } = foldedWords(panel, now, speech);
  const ending = end != null && (
    <Words
      size={14}
      weight="semibold"
      figures
      {...(!big && { numberOfLines: 1 })}
      style={!big && styles.fixed}
    >
      {end}
    </Words>
  );

  return (
    <TitleCap.Provider value={CUE * GROWS_TO}>
      <Pressable
        ref={ref}
        onPress={onPress}
        style={({ pressed }) => [
          styles.band,
          { paddingHorizontal: phone ? tokens.spaceXxl : tokens.space5xl },
          big && styles.fromTop,
          pressed && styles.pressed,
          !up && styles.unseen,
        ]}
        pointerEvents={up ? 'auto' : 'none'}
        focusable={up}
        {...(!up && unheard)}
        onLayout={({ nativeEvent }) => onTall(nativeEvent.layout.height)}
        accessible={up}
        accessibilityRole="button"
        accessibilityLabel={said}
        testID={up ? 'demo.todayHome.folded' : undefined}
      >
        <AtFirstLine on={big} words={name == null ? CUE : 12.5} line={1.35} mark={mark}>
          <View style={styles.marks}>
            <View style={styles.dot} />
            <EventMark event={panel.event} side={28} round={9} />
          </View>
        </AtFirstLine>
        <View style={styles.words}>
          {name != null && (
            <Words
              size={12.5}
              line={1.35}
              weight="semibold"
              ink={tokens.colorInkSecondary}
              numberOfLines={1}
            >
              {name}
            </Words>
          )}
          <Words size={CUE} line={1.35} weight="bold" numberOfLines={big ? CUE_LINES : 1}>
            {cue}
          </Words>
          {big && ending}
        </View>
        {!big && ending}
      </Pressable>
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({
  fixed: { flexShrink: 0 },
  pressed: { opacity: tokens.opacityPressed },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    zIndex: 1,
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: BOARD.colorPage,
  },
  fromTop: { alignItems: 'flex-start' },
  unseen: { opacity: 0 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorBroken },
  words: { flex: 1, minWidth: 0, gap: 1 },
});
