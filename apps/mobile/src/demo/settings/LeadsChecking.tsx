import { useFocusEffect } from 'expo-router';
import { type Ref, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { Ask, TextAction, TurningMark } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  answered,
  CHECK_HELD_MS,
  CHECK_MS,
  checkFrom,
  type LeadsCheck,
  type LeadsCheckStart,
  left,
  tapped,
  triedAgain,
} from './leadsCheck.ts';
import { HANDOVER_WORDS as W } from './MembersHandoverWords.ts';
import { REACH_CHECK_MS } from '../bandHolds/bandHold.ts';
import { useReach } from '../bandHolds/Reach.tsx';

/** Leave's or Remove's check on its own row: the list comes in after a moment and `onIn` opens the Ask whole; going elsewhere first opens nothing. */
export function useLeadsCheck(start: LeadsCheckStart, onIn: () => void) {
  const [check, setCheck] = useState<LeadsCheck>(() => checkFrom(start));
  const held = useRef(start === 'checking');
  const arrive = useRef(onIn);
  // With the demo's connection on, the check is out long enough to cut Soirely off while it is in flight; unanswered, the band comes and the failed Ask opens (sc-188919).
  const reach = useReach();
  const reachNow = useRef(reach);
  const reaching = reach != null;

  useEffect(() => {
    arrive.current = onIn;
    reachNow.current = reach;
  });

  useEffect(() => {
    if (check !== 'checking') return;
    const timer = setTimeout(
      () => {
        held.current = false;
        const cameIn = reachNow.current?.answersNow() ?? true;
        if (!cameIn) reachNow.current?.lost();
        const { check: next, opens } = answered('checking', cameIn);
        setCheck(next);
        if (opens) arrive.current();
      },
      held.current ? CHECK_HELD_MS : reaching ? REACH_CHECK_MS : CHECK_MS,
    );

    return () => clearTimeout(timer);
  }, [check, reaching]);

  useFocusEffect(useCallback(() => () => setCheck(left), []));

  return {
    check,
    tap: () => setCheck(tapped),
    tryAgain: () => setCheck(triedAgain),
    close: () => setCheck('idle'),
  };
}

/** A red opener that checks before its Ask: the label stays put with the turning mark after it, its line becomes the checking words, read out, and a second tap opens nothing. */
export function CheckingAction({
  label,
  consequence,
  checking,
  onPress,
  testID,
  ref,
}: {
  label: string;
  consequence: string;
  checking: string | null;
  onPress: () => void;
  testID: string;
  ref?: Ref<ViewInstance> | undefined;
}) {
  const busy = checking != null;

  return (
    <View>
      <Pressable
        ref={ref}
        onPress={busy ? undefined : onPress}
        style={({ pressed }) => [styles.action, pressed && !busy && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={busy ? { busy: true } : undefined}
        accessibilityLabel={label}
        testID={testID}
      >
        <Text size={15} weight="semibold" accessible={false} style={styles.label}>
          {label}
        </Text>
        {busy && <TurningMark side={14} />}
      </Pressable>
      {busy ? (
        <ReadOut words={checking} testID={`${testID}.checking`}>
          <Text size={14} weight="medium" style={styles.line}>
            {checking}
          </Text>
        </ReadOut>
      ) : (
        <Text size={14} weight="medium" style={styles.line}>
          {consequence}
        </Text>
      )}
    </View>
  );
}

/** The list did not come: the failed line and Try again in the body, and only the way back in the row, so no verb lands where it was. */
export function NotLoadedAsk({
  open,
  opener,
  title,
  line,
  failed,
  keep,
  onKeep,
  onTryAgain,
  testID,
}: {
  open: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  title: string;
  line: string;
  failed: string;
  keep: { label: string; testID: string };
  onKeep: () => void;
  onTryAgain: () => void;
  testID: string;
}) {
  return (
    <Ask
      open={open}
      opener={opener}
      title={title}
      line={line}
      body={
        <View style={styles.notLoaded}>
          <ReadOut words={failed} interrupts accessibilityRole="alert" style={styles.failed}>
            <View style={styles.failedMark}>
              <Glyph name="alert" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
            </View>
            <Text size={15} weight="medium" style={styles.failedWords}>
              {failed}
            </Text>
          </ReadOut>
          <TextAction label={W.tryAgain} onPress={onTryAgain} testID={`${testID}.tryAgain`} />
        </View>
      }
      keep={keep}
      confirm={null}
      onKeep={onKeep}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  action: {
    minHeight: tokens.sizeHit,
    minWidth: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: 11,
  },
  pressed: { opacity: tokens.opacityPressed },
  label: { flexShrink: 1, lineHeight: 22, color: tokens.colorBroken },
  line: { color: tokens.colorInkSecondary, lineHeight: 14 * 1.45 },
  notLoaded: { alignItems: 'flex-start', gap: tokens.spaceXxs },
  failed: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  failedMark: { marginTop: tokens.spaceHair },
  failedWords: { flex: 1, minWidth: 0, lineHeight: 15 * 1.45 },
});
