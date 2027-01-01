import { formatEventDate } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertLine } from '../../components/AlertLine.tsx';
import { DestructiveButton } from '../../components/Buttons.tsx';
import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { TextAction } from '../../components/Summary.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import type { SampleEvent } from './EventsSample.ts';

const QUESTION_LINES = 4;
/** The sheet scrolls, not the field, so a long reply is there in full. */
const WHOLE = 4000;
const TITLE_ROW_FROM = 76;
const NOTE_LINES = 4;
const NOTE_LINE = 23;
export const NARROW = 360;
const RING = 2;
const RING_GAP = 2;

/** Which event is about to change: a long name gives way, the date never does, and both are read in full. */
function EventWords({ event, style }: { event: SampleEvent; style: StyleProp<ViewStyle> }) {
  const day = formatEventDate(event.startsAt, event.timeZone, dateLocale(), false);

  return (
    <View
      style={[styles.event, style]}
      pointerEvents="none"
      accessible
      accessibilityLabel={`${event.name} · ${day}`}
      testID="answers.event"
    >
      <Text size={14} weight="medium" numberOfLines={1} style={styles.eventName}>
        {event.name}
      </Text>
      <Text size={14} weight="medium" style={styles.eventDay}>
        {` · ${day}`}
      </Text>
    </View>
  );
}

/** The sheet's header with the event under its title. */
export function EventLine({ event, children }: { event: SampleEvent | null; children: ReactNode }) {
  const { fontScale, width } = useWindowDimensions();
  const [nav, setNav] = useState(0);
  if (event == null) return children;
  const starts = nav >= TITLE_ROW_FROM * fontScale;

  return (
    <View style={styles.head}>
      <View onLayout={(laid) => setNav(laid.nativeEvent.layout.height)}>{children}</View>
      <EventWords
        event={event}
        style={[
          styles.underNav,
          starts ? styles.eventStart : styles.eventMiddle,
          width < NARROW && styles.underNavNarrow,
        ]}
      />
    </View>
  );
}

/** A field whose edge stays its own when focused, with the ring outside it; `reads` keeps the words to select and copy. */
export function AnswerWords({
  label,
  value,
  error,
  oneLine = false,
  reads,
  autoFocus = false,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  error: string | null;
  oneLine?: boolean;
  reads: boolean;
  autoFocus?: boolean;
  onChange: (words: string) => void;
  testID: string;
}) {
  const [focused, setFocused] = useState(false);
  const wrong = error != null;
  const shared = {
    accessibilityLabel: label,
    value,
    wrong,
    testID,
  };
  const edge = { borderColor: wrong ? tokens.colorBroken : tokens.colorFieldBorder };

  return (
    <View style={styles.labelled}>
      <Text size={14} weight="semibold">
        {label}
      </Text>
      {reads ? (
        <View style={styles.read}>
          <Text size={16} weight="medium" selectable style={styles.readWords} testID={testID}>
            {value}
          </Text>
        </View>
      ) : (
        <View onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
          {oneLine ? (
            <TextField
              {...shared}
              onChangeText={(words) => onChange(words.replace(/\n+/gu, ' '))}
              grows={QUESTION_LINES}
              autoFocus={autoFocus}
              style={[styles.field, edge]}
            />
          ) : (
            <TextField
              {...shared}
              multiline
              scrollEnabled
              onChangeText={onChange}
              style={[styles.field, styles.note, edge]}
            />
          )}
          {focused && (
            <View
              pointerEvents="none"
              style={[styles.ring, !oneLine && styles.ringNote]}
              testID={`${testID}.ring`}
            />
          )}
        </View>
      )}
      {error != null && <AlertLine text={error} />}
    </View>
  );
}

/** Which event's pair goes, and which pair, whole in every state; the sentence under it is all that changes. Wrapped, the verb is on top. */
export function RemoveAsk({
  title,
  event,
  question,
  line,
  failed,
  keep,
  go,
  busy,
  onKeep,
  onGo,
}: {
  title: string;
  event: SampleEvent | null;
  question: string;
  line: string;
  /** Takes the line's place, since the line would no longer be true. */
  failed: string | null;
  keep: string;
  go: string | null;
  busy: string | undefined;
  onKeep: () => void;
  onGo: () => void;
}) {
  const phone = useLayout().kind === 'phone';
  const narrow = useWindowDimensions().width < NARROW;
  const insets = useSafeAreaInsets();
  const heading = useRef<TextHandle>(null);
  const waits = busy != null;
  useReadOut(failed);

  useEffect(() => {
    const focus = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);

    return () => clearTimeout(focus);
  }, []);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.scrim,
        { paddingTop: insets.top + tokens.spaceLg, paddingBottom: insets.bottom + tokens.spaceLg },
      ]}
    >
      <View
        style={[styles.dialog, { maxWidth: phone ? 340 : 400 }]}
        accessibilityViewIsModal
        onAccessibilityEscape={waits ? undefined : onKeep}
        testID="answers.ask"
      >
        <ScrollView
          style={styles.dialogScroll}
          contentContainerStyle={[styles.dialogInside, narrow && styles.dialogNarrow]}
          bounces={false}
          scrollEnabled
        >
          <View style={styles.askHead}>
            <Text
              ref={heading}
              size={18}
              weight="bold"
              accessibilityRole="header"
              style={styles.ask}
            >
              {title}
            </Text>
            {event != null && <EventWords event={event} style={styles.eventStart} />}
          </View>
          <View style={styles.which}>
            <Text size={15.5} weight="bold" style={styles.readWords} testID="answers.which">
              {question}
            </Text>
          </View>
          {failed == null ? (
            <Text size={15} weight="medium" style={styles.line}>
              {line}
            </Text>
          ) : (
            <View style={styles.failed}>
              <View style={styles.failedMark}>
                <Glyph name="alert" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
              </View>
              <Text size={15} weight="medium" style={styles.failedLine}>
                {failed}
              </Text>
            </View>
          )}
          <View style={styles.acts}>
            <TextAction label={keep} off={waits} onPress={onKeep} testID="answers.keep" />
            {go != null && (
              <DestructiveButton
                label={go}
                busyLabel={busy}
                busy={waits}
                stacked={false}
                onPress={onGo}
                testID="answers.remove"
              />
            )}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  event: { flexDirection: 'row' },
  /** Up over the nav's own rule, which moves under the event. */
  underNav: {
    marginTop: -9,
    paddingBottom: 9,
    paddingHorizontal: tokens.spaceXxl,
    backgroundColor: tokens.colorCard,
  },
  /** What keeps the longest notice and its Try again whole above a 320 phone's keyboard. */
  underNavNarrow: { marginTop: -12, paddingBottom: tokens.spaceXs },
  eventMiddle: { justifyContent: 'center' },
  eventStart: { justifyContent: 'flex-start' },
  eventName: { flexShrink: 1, color: tokens.colorInkSecondary, lineHeight: 18 },
  eventDay: {
    flexShrink: 0,
    color: tokens.colorInkSecondary,
    lineHeight: 18,
    ...(Platform.OS === 'web' ? { whiteSpace: 'pre' as never } : {}),
  },
  labelled: { gap: 7 },
  field: { paddingHorizontal: tokens.spaceLg - 0.5, borderWidth: 1.5 },
  note: {
    paddingVertical: 10.5,
    minHeight: NOTE_LINES * NOTE_LINE + 24,
    maxHeight: WHOLE,
    paddingLeft: 14.5,
    paddingRight: 10.5,
    borderRadius: tokens.radiusInset,
    lineHeight: NOTE_LINE,
    textAlignVertical: 'top',
  },
  ring: {
    position: 'absolute',
    top: -(RING + RING_GAP),
    right: -(RING + RING_GAP),
    bottom: -(RING + RING_GAP),
    left: -(RING + RING_GAP),
    borderWidth: RING,
    borderColor: tokens.colorAccent,
    borderRadius: tokens.radiusField + RING + RING_GAP,
  },
  ringNote: { borderRadius: tokens.radiusInset + RING + RING_GAP },
  read: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  readWords: { lineHeight: 23 },
  scrim: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXxl,
    backgroundColor: tokens.scrimDialog,
  },
  dialog: {
    width: '100%',
    maxHeight: '100%',
    overflow: 'hidden',
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
  },
  dialogScroll: { flexGrow: 0, flexShrink: 1 },
  dialogInside: { gap: 10, padding: tokens.space3xl, paddingBottom: tokens.spaceXxl },
  /** What keeps the longest question and failure whole on a 320 x 568 phone, with no scrolling. */
  dialogNarrow: { padding: tokens.spaceXl, paddingBottom: tokens.spaceLg },
  askHead: { gap: 3 },
  ask: { lineHeight: 18 * 1.3 },
  which: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  line: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.45 },
  failed: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  failedMark: { marginTop: tokens.spaceHair },
  failedLine: { flex: 1, lineHeight: 15 * 1.45 },
  acts: {
    flexDirection: 'row',
    flexWrap: 'wrap-reverse',
    justifyContent: 'flex-end',
    alignItems: 'center',
    columnGap: tokens.space3xl,
    rowGap: tokens.spaceXs,
    paddingTop: tokens.spaceSm,
  },
});
