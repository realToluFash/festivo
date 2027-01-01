import { type Ref, useLayoutEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { bandPieces } from '../bandFit.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { Band } from '../guestList/GuestListFrame.tsx';
import { useListWords } from '../guestList/GuestListSpeech.tsx';
import { PillWords, useTextScale } from '../overviewStages/StageMarks.tsx';
import { JEWELS } from '../overviewStages/overviewStagesTokens.ts';
import { useSpeech } from './WriteSpeech.tsx';
import { FIELD_MOST } from './composerFit.ts';
import type { Retry } from './useTriesAgain.ts';
import { useParts, useWhole } from './useWholeRows.ts';
import { BAND } from './wholeRows.ts';
import { offlineName } from './writeLines.ts';
import { story } from './writeWords.ts';

/** The offline band first in the box, where the keyboard leaves it no room over the page. */
export function BandRow({
  asOf,
  side,
  retry,
  statusRef,
  retryRef,
  onHigh,
}: {
  asOf: string;
  side: number;
  retry: Omit<Retry, 'watched'>;
  statusRef: Ref<ViewInstance>;
  retryRef: Ref<ViewInstance>;
  /** Told how tall it is, and 0 as it goes. */
  onHigh: (high: number) => void;
}) {
  const { t } = useSpeech();
  const row = useWhole(BAND);
  const { part, control } = useParts(BAND);
  const { onPress, ...held } = control('line/again', retry.again);
  useLayoutEffect(() => () => onHigh(0), [onHigh]);

  return (
    <View
      {...row}
      onLayout={(event) => {
        row.onLayout(event);
        onHigh(event.nativeEvent.layout.height);
      }}
      style={styles.row}
      testID="demo.write.band"
    >
      <View {...part('line')}>
        <Band
          asOf={asOf}
          side={side}
          most={FIELD_MOST}
          busy={retry.busy}
          status={retry.still ? story(t, 'stillOffline') : undefined}
          laterStatus={story(t, 'stillOffline')}
          statusRef={statusRef}
          retryRef={retryRef}
          held={held}
          onRetry={onPress}
        />
      </View>
    </View>
  );
}

/** The band's first words in the bar, which lead back to it once it is out of view. */
export function ToBand({
  asOf,
  onPress,
}: {
  asOf: string;
  /** Told whether a hardware keyboard's focus was on it. */
  onPress: (byKeys: boolean) => void;
}) {
  const focused = useRef(false);
  const speech = useSpeech();
  const { offlineWords } = useListWords();
  const scale = Math.min(useTextScale(), FIELD_MOST);

  return (
    <Pressable
      onPress={() => onPress(focused.current)}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
      }}
      style={({ pressed }) => [styles.way, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={offlineName(speech, asOf)}
      accessibilityHint={story(speech.t, 'toBand')}
      testID="demo.write.toBand"
    >
      <Glyph name="wifiOff" size={13 * scale} ink={tokens.colorInkOnDark} weight={2.4} />
      <PillWords
        size={14}
        line={1.3}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        maxFontSizeMultiplier={FIELD_MOST}
        numberOfLines={1}
      >
        {bandPieces(offlineWords(asOf)).status}
      </PillWords>
      <KitMark name="up" size={11 * scale} ink={tokens.colorInkOnDark} weight={2.6} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingTop: 2, paddingBottom: 4 },
  way: {
    minHeight: tokens.sizeHit,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: 14,
    paddingRight: 18,
    borderRadius: 22,
    backgroundColor: JEWELS.topaz[0],
  },
  pressed: { opacity: tokens.opacityPressed },
});
