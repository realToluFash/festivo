import { useEffect, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { glide } from '../../motion.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useArrival } from './AddingGuestsLayer.tsx';
import { PillWords, WideButton } from './AddingGuestsParts.tsx';
import type { Leaving } from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { story } from './addingGuestsWords.ts';

/** Discard the picked people, or leave a save nobody has confirmed. Keep reviewing leads, and is what Back does. */
export function LeaveAsk({
  leaving,
  source,
  count,
  onKeep,
  onLeave,
}: {
  leaving: Extract<Leaving, 'discard' | 'unconfirmed'>;
  source: Source;
  count: number;
  onKeep: () => void;
  onLeave: () => void;
}) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const discards = leaving === 'discard';
  const from = source === 'pasted' ? 'pastedGuests' : 'fromContacts';

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]}>
      <View
        style={styles.dialog}
        accessibilityViewIsModal
        onAccessibilityEscape={onKeep}
        testID="demo.addingGuests.leave"
      >
        <ScrollView bounces={false} contentContainerStyle={styles.inside}>
          <Words
            ref={heading}
            size={20}
            line={1.25}
            weight="bold"
            accessible
            accessibilityRole="header"
          >
            {discards ? t(`${from}.discardTitle`, { count }) : story(t, 'leaveTitle')}
          </Words>
          <Words size={15} line={1.45} ink={tokens.colorInkSecondary} accessible>
            {discards ? t(`${from}.discardLine`) : story(t, 'leaveLine')}
          </Words>
          <View style={styles.actions}>
            <WideButton
              label={t('fromContacts.keepReviewing')}
              kind="main"
              onPress={onKeep}
              testID="demo.addingGuests.leave.keep"
            />
            <WideButton
              label={discards ? t('fromContacts.discard') : story(t, 'returnToGuests')}
              kind="tint"
              onPress={onLeave}
              testID="demo.addingGuests.leave.leave"
            />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

export function AddedToast({ count, onGone }: { count: number; onGone: () => void }) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const words = t('fromContacts.added', { count });
  const [shown] = useState(() => new Animated.Value(0));
  const mark = useMarkSize(18);
  useReadOut(words);

  useEffect(() => {
    const run = glide(shown, 1, tokens.motionBase);
    run.start();
    const gone = setTimeout(onGone, tokens.toastLifetime);

    return () => {
      run.stop();
      clearTimeout(gone);
    };
  }, [shown, onGone]);

  return (
    <Animated.View
      style={[
        styles.toast,
        phone ? styles.toastPhone : styles.toastPad,
        {
          bottom: phone
            ? tabBarFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceMd
            : Math.max(insets.bottom, tokens.space6xl),
          opacity: shown,
        },
      ]}
      pointerEvents="none"
      testID="demo.addingGuests.toast"
    >
      <View style={[styles.done, { width: mark, height: mark, borderRadius: mark / 2 }]}>
        <Glyph name="tick" size={Math.round(mark * 0.6)} ink={tokens.colorInkOnDark} weight={3.2} />
      </View>
      <PillWords
        size={15}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        accessible
        accessibilityLabel={words}
        style={styles.toastWords}
      >
        {words}
      </PillWords>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spaceXxl,
    backgroundColor: tokens.scrimDialog,
  },
  dialog: {
    width: 320,
    maxWidth: '100%',
    maxHeight: '90%',
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 8, padding: 20, paddingBottom: 16 },
  actions: { gap: 8, paddingTop: 8 },
  toast: {
    position: 'absolute',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: tokens.colorInk,
    boxShadow: BOARD.shadowToast,
  },
  toastPhone: { left: 20, right: 20 },
  toastPad: { alignSelf: 'center', width: 420 },
  toastWords: { flexShrink: 1 },
  done: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.colorAccent },
});
