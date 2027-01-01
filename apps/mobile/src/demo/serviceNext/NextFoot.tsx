import type { FloorRead } from '@soirely/domain';
import { useState } from 'react';
import {
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { TAB_GAP, useTabLabels } from '../../components/UndoBand.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { INK2 } from './NextKit.tsx';
import type { Now } from './nextNow.ts';
import { doneWords, hourOf, spoken } from './nextWords.ts';
import { usePress } from './PressZone.tsx';

const TABS = {
  phone: ['service.next.title', 'service.floor.title'],
  pad: ['service.next.title', 'service.floor.title', 'service.run.title'],
} as const;
const [HERE] = TABS.phone;

/** The service's own tabs, as tall at any text size. */
export function ServiceTabBar({
  phone,
  tabs = TABS[phone ? 'phone' : 'pad'],
  here: current = HERE,
  onTab,
  style,
}: {
  phone: boolean;
  /** The words of each, by their keys, and which of them this is. */
  tabs?: readonly string[];
  here?: string;
  onTab: (tab: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useSpeech();
  const { fontScale } = useWindowDimensions();
  const [bar, setBar] = useState(0);
  const labels = tabs.map((tab) => t(tab));
  const fit = useTabLabels(labels, fontScale, bar);

  return (
    <View
      style={[styles.tabs, style]}
      accessibilityRole="tablist"
      onLayout={({ nativeEvent }) => setBar(nativeEvent.layout.width - INSIDE * 2)}
      testID="next.tabs"
    >
      {fit.measure}
      {tabs.map((tab, at) => {
        const here = tab === current;

        return (
          <Pressable
            key={tab}
            onPress={() => onTab(labels[at] ?? '')}
            style={({ pressed }) => [
              styles.tab,
              { paddingHorizontal: fit.pad },
              here && styles.tabHere,
              pressed && !here && styles.pressed,
            ]}
            accessibilityRole="tab"
            accessibilityLabel={labels[at] ?? ''}
            accessibilityState={{ selected: here }}
            testID={`next.tab.${tab.split('.')[1] ?? ''}`}
          >
            <Words
              key={fit.size}
              size={fit.size ?? 15}
              line={1.1}
              weight={here ? 'bold' : 'semibold'}
              ink={here ? tokens.colorAccent : INK2}
              allowFontScaling={false}
              numberOfLines={1}
              style={fit.size == null && styles.unseen}
            >
              {labels[at]}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

/** It stands over the list, which has to be seen and scrolled beside it at the largest text. */
const MOST = { maxFontSizeMultiplier: 2 };

/** What the last step did, until when it can be taken back, and the way to. */
/** It stands over the list, which has to be seen and scrolled beside it at the largest text. */
const MOST = { maxFontSizeMultiplier: 2 };

export function UndoLine({
  now,
  floor,
  onUndo,
  onTall,
}: {
  now: Now;
  floor: FloorRead;
  onUndo: () => void;
  onTall: (tall: number) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const mark = useMarkSize(16);
  const clock = useMarkSize(14);
  const stacked = useStacked();
  const { undo } = now;
  if (undo == null) return null;
  const done = doneWords(speech, floor, undo.done);
  const until = t('service.floor.undoUntil', { time: hourOf(undo.until) });
  const waits = now.kept.includes(undo.step);

  return (
    <View
      style={[styles.undo, stacked && styles.undoStacked]}
      onLayout={({ nativeEvent }) => onTall(nativeEvent.layout.height)}
      testID="next.undoLine"
    >
      <View
        style={[styles.undoWords, stacked && styles.undoWordsStacked]}
        accessible
        accessibilityLabel={spoken([done, until, waits && t('service.waitingToSend')])}
      >
        <Words size={15} weight="semibold" {...MOST}>
          {done}
        </Words>
        <View style={styles.undoUntil}>
          <Words size={13} ink={INK2} figures {...MOST}>
            {until}
          </Words>
          {waits && (
            <View style={styles.waits}>
              <Mark name="clock" size={clock} ink={tokens.colorInk} weight={2.2} />
              <Words size={13} weight="semibold" {...MOST}>
                {t('service.waitingToSend')}
              </Words>
            </View>
          )}
        </View>
      </View>
      <Pressable
        onPress={() => press(onUndo)}
        style={({ pressed }) => [styles.undoPress, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={spoken([t('service.floor.undo'), done])}
        testID="next.undo"
      >
        <Mark name="undo" size={mark} ink={tokens.colorAccent} weight={2.4} />
        <Words size={15} line={1.2} weight="semibold" ink={tokens.colorAccent} {...MOST}>
          {t('service.floor.undo')}
        </Words>
      </Pressable>
    </View>
  );
}

const INSIDE = 4;

const styles = StyleSheet.create({
  tabs: {
    height: PHONE_TAB_BAR,
    flexDirection: 'row',
    gap: TAB_GAP,
    padding: INSIDE,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: PHONE_TAB_BAR / 2,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 8px 24px rgba(13,13,18,0.10)',
  },
  tab: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 27,
  },
  tabHere: { backgroundColor: tokens.colorAccentTint },
  unseen: { opacity: 0 },
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowToast,
  },
  undoStacked: { flexDirection: 'column', alignItems: 'stretch' },
  undoWords: { flex: 1, minWidth: 0, gap: 2 },
  undoWordsStacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  undoUntil: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  waits: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  undoPress: {
    flexShrink: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 24,
  },
  pressed: { opacity: 0.6 },
});
