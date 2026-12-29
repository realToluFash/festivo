import { type RefObject, useEffect, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { glide } from '../../motion.ts';
import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { PillWords, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { useArrival } from '../layerHooks.ts';
import { Measured } from '../Measured.tsx';
import { WideButton } from './AddingGuestsParts.tsx';
import { type Leaving, askWidth, askWidths } from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { story } from './addingGuestsWords.ts';
import { useUnder } from './useUnder.ts';

/** The empty end of the question, under its last button. */
const ENDS = 17;
const UNDER_STATUS = 12;
const OVER_FOOT = 20;

interface Way {
  label: string;
  hint?: string | undefined;
  onPress: () => void;
  testID: string;
}

interface Question {
  title: string;
  line: string;
  /** What else the other way does. With it, the question grows at the accessibility sizes, only as wide as it takes to stand whole. */
  further?: string | undefined;
  keep: Way;
  other: Way;
}

/** The app's question over what it is about: the way that keeps everything leads, and is what Back does. */
export function Ask({
  width = 320,
  testID,
  ...question
}: Question & { width?: number; testID: string }) {
  const heading = useArrival(false);
  const stacked = useStacked();
  const insets = useSafeAreaInsets();
  const { width: grown, known, measure } = useGrownWidth(question, testID);
  /** Its two ways on are under its lower edge until it is scrolled to them, and the edge says so. */
  const { under, seen } = useUnder(stacked, ENDS);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.scrim,
        stacked && [styles.scrimWhole, { paddingTop: insets.top + UNDER_STATUS }],
      ]}
    >
      {measure}
      <View
        style={[
          styles.dialog,
          { width },
          stacked && [styles.whole, { width: grown }, !known && styles.unseen],
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={question.keep.onPress}
        testID={testID}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={styles.inside}
          {...seen}
          testID={`${testID}.body`}
        >
          <Inside heading={heading} {...question} />
        </ScrollView>
        {stacked && (
          <View
            style={[StyleSheet.absoluteFill, !under && styles.unseen]}
            pointerEvents="none"
            testID={`${testID}.under`}
          >
            <MoreFade on="card" shown />
            <View style={styles.shade} />
          </View>
        )}
      </View>
    </View>
  );
}

function Inside({
  heading,
  title,
  line,
  further,
  keep,
  other,
}: Question & { heading?: RefObject<TextHandle | null> }) {
  return (
    <>
      <Wording
        {...(heading && { ref: heading })}
        size={20}
        line={1.25}
        weight="bold"
        accessible
        heading
        tracking={-0.01}
      >
        {title}
      </Wording>
      <Wording size={15} line={1.45} ink={tokens.colorInkSecondary} accessible>
        {line}
      </Wording>
      {further != null && (
        <Wording size={15} line={1.45} ink={tokens.colorInkSecondary} accessible>
          {further}
        </Wording>
      )}
      <View style={styles.actions}>
        <WideButton kind="main" {...keep} />
        <WideButton kind="tint" {...other} />
      </View>
    </>
  );
}

const UNSEEN = { onPress: () => {}, testID: 'demo.addingGuests.measured' };

/** How wide it is at the accessibility sizes. Where it can grow it is laid out unseen at every width it could have, and is its widest until the least is known, so its words need no second fit. */
function useGrownWidth(question: Question, testID: string) {
  const stacked = useStacked();
  const { width: across, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const [tall, setTall] = useState<Readonly<Record<number, number>>>({});
  const widths = askWidths(across);
  if (!stacked || question.further == null || widths.length === 1)
    return { width: widths[0], known: true, measure: null };
  const { keep, other } = question;
  const least = askWidth(widths, tall, height - top - UNDER_STATUS - OVER_FOOT);

  return {
    width: least ?? Math.max(...widths),
    known: least != null,
    measure: (
      <Measured>
        {widths.map((width) => (
          <View
            key={width}
            style={[styles.inside, styles.apart, { width }]}
            onLayout={({ nativeEvent }) =>
              setTall((was) => ({ ...was, [width]: nativeEvent.layout.height }))
            }
            testID={`${testID}.at.${width}`}
          >
            <Inside {...question} keep={{ ...keep, ...UNSEEN }} other={{ ...other, ...UNSEEN }} />
          </View>
        ))}
      </Measured>
    ),
  };
}

/** Discard the picked people, or leave a save nobody has confirmed. */
export function LeaveAsk({
  leaving,
  source,
  count,
  waiting = 0,
  saved,
  onKeep,
  onLeave,
}: {
  leaving: Extract<Leaving, 'discard' | 'unconfirmed'>;
  source: Source;
  count: number;
  /** How many of the pick no review has had yet. */
  waiting?: number;
  /** An earlier review of the same pick is on the guest list. */
  saved: boolean;
  onKeep: () => void;
  onLeave: () => void;
}) {
  const { t } = useSpeech();
  const discards = leaving === 'discard';
  const from = source === 'pasted' ? 'pastedGuests' : 'fromContacts';
  const detail = saved ? story(t, 'discardRest') : t(`${from}.discardLine`);
  const further =
    discards || waiting === 0 ? undefined : story(t, 'leaveWaiting', { count: waiting });

  return (
    <Ask
      title={discards ? t(`${from}.discardTitle`, { count }) : story(t, 'leaveTitle')}
      line={discards ? detail : story(t, 'leaveLine')}
      further={further}
      keep={{
        label: t('fromContacts.keepReviewing'),
        onPress: onKeep,
        testID: 'demo.addingGuests.leave.keep',
      }}
      other={{
        label: discards ? t('fromContacts.discard') : story(t, 'returnToGuests'),
        hint: further,
        onPress: onLeave,
        testID: 'demo.addingGuests.leave.leave',
      }}
      testID="demo.addingGuests.leave"
    />
  );
}

export function AddedToast({
  words,
  onGone,
  testID = 'demo.addingGuests.toast',
}: {
  words: string;
  onGone: () => void;
  testID?: string;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const [shown] = useState(() => new Animated.Value(0));
  const mark = useMarkSize(18);
  const stacked = useStacked();
  const look = { size: 15, weight: 'semibold', ink: tokens.colorInkOnDark } as const;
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
      testID={testID}
    >
      <View style={[styles.done, { width: mark, height: mark, borderRadius: mark / 2 }]}>
        <Glyph name="tick" size={Math.round(mark * 0.6)} ink={tokens.colorInkOnDark} weight={3.2} />
      </View>
      {stacked ? (
        <WholeLine {...look} style={styles.toastWhole}>
          {words}
        </WholeLine>
      ) : (
        <PillWords {...look} accessible accessibilityLabel={words} style={styles.toastWords}>
          {words}
        </PillWords>
      )}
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
  scrimWhole: { paddingHorizontal: 0, paddingBottom: OVER_FOOT },
  whole: { maxHeight: '100%' },
  unseen: { opacity: 0 },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 16,
    backgroundImage: 'linear-gradient(180deg, rgba(13,13,18,0) 0%, rgba(13,13,18,0.18) 100%)',
  },
  dialog: {
    maxWidth: '100%',
    maxHeight: '90%',
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 8, padding: 20, paddingBottom: 16 },
  /** In the flow of a box of no height it would be given none. */
  apart: { position: 'absolute' },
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
  toastWhole: { flex: 1, minWidth: 0 },
  done: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.colorAccent },
});
