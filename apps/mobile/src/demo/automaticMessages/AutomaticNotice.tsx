import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { useRise } from '../layerHooks.ts';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useWords } from './AutomaticSpeech.tsx';

const TICK_MS = 250;
const WIDE = 440;
/** Under the bar, and under an upright iPad's areas too. */
const UNDER = { phone: 57, landscape: 68, portrait: 118 };

/** components/Toast.tsx's rules under this board's drawing: a change to that toast's lifetime or hold belongs here too. */
export function AutomaticNotice({ words, onClose }: { words: string; onClose: () => void }) {
  const { t } = useWords();
  const { top } = useSafeAreaInsets();
  const under = UNDER[useShellLayout()];
  const rise = useRise(tokens.motionRise);
  const mark = useMarkSize(16);
  const held = useRef(false);
  const close = useRef(onClose);

  useReadOut(words);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    let answered = false;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (on) held.current = true;
      })
      .finally(() => {
        answered = true;
      });
    let left = tokens.toastLifetime;
    const timer = setInterval(() => {
      if (!answered || held.current) return;
      left -= TICK_MS;
      if (left <= 0) close.current();
    }, TICK_MS);

    return () => clearInterval(timer);
  }, []);

  return (
    <View style={[styles.place, { top: top + under }]} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.notice,
          {
            opacity: rise.interpolate({
              inputRange: [0, tokens.motionRise],
              outputRange: [1, 0],
            }),
            transform: [{ translateY: rise }],
          },
        ]}
        onTouchStart={() => {
          held.current = true;
        }}
        onTouchEnd={() => {
          held.current = false;
        }}
        testID="demo.automatic.notice"
      >
        <Words
          size={15}
          line={1.35}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          accessible
          style={styles.words}
        >
          {words}
        </Words>
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('toast.close')}
          testID="demo.automatic.notice.close"
        >
          <KitMark name="x" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    left: tokens.spaceXl,
    right: tokens.spaceXl,
    alignItems: 'center',
  },
  notice: {
    width: '100%',
    maxWidth: WIDE,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 1,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceHair,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInk,
    boxShadow: BOARD.shadowToast,
  },
  words: { flex: 1, minWidth: 0, paddingVertical: 10 },
  close: {
    minWidth: tokens.sizeHit,
    minHeight: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: tokens.opacityPressed },
});
