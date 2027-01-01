import { type ReactNode, type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PixelRatio, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import {
  BACK_GLYPH,
  HEADER_TEXT,
  NAV_BUTTON_SIDE,
  NAV_LEAST,
  NAV_SIDE,
  TITLE_ROW_SIDE,
  backWidth,
  buttonWidth,
  headerForm,
  titleOnItsRow,
} from '../layout/focusedHeader.ts';
import { sendingName } from '../kit/readOut.ts';
import { useBoldText } from '../theme/boldText.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { useSendingWords, useTurningWords } from './ReadOut.tsx';
import { TurningMark } from './SummaryRows.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { MeasuredWords } from './Title.tsx';

export interface FocusVerb {
  label: string;
  on: boolean;
  /** `sendingSaid` is awaited before the answer closes the screen (sc-166076). */
  onPress: (sendingSaid: () => Promise<void>) => void;
  removes?: boolean;
  /** While its request is out: the turning mark and its words in Ink 2, off until the answer. */
  busy?: boolean;
  /** Its words while busy, read out once as the press is sent (sc-149967). */
  busyLabel?: string | undefined;
  /** Without busyLabel, said once as the turning mark shows and never shown, "One moment…" when unset (sc-170868). */
  busyHeard?: string | undefined;
  /** False draws it busy as an idle verb that is off, with no turning mark, as Organisation details' Save. */
  marked?: boolean;
  testID?: string;
}

const BUSY_MARK = 14;

/** The first of the header's forms that keeps every word whole; a back label shortens to "Back" before the title takes a second line, as iOS does. */
export function FocusNav({
  title,
  titleRef,
  verb,
  back,
  cancels,
  cancelLabel,
  waits,
  onCancel,
  cancelTestID,
  quiet = false,
}: {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  verb: FocusVerb | null;
  back: string | undefined;
  cancels: boolean;
  cancelLabel?: string | undefined;
  waits: boolean;
  onCancel: () => void;
  cancelTestID?: string | undefined;
  /** Hidden from TalkBack, so a sheet that has just closed does not leave its focus on Cancel before it reaches the opener (sc-104673). */
  quiet?: boolean;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const verbLabel = verb?.busy === true ? (verb.busyLabel ?? verb.label) : verb?.label;
  const turning = verb?.busy === true && verb.marked !== false;
  const sendingSaid = useSendingWords(verb?.busy === true ? verb.busyLabel : undefined);
  useTurningWords(turning, verb?.busyLabel, verb?.busyHeard);
  const size = HEADER_TEXT * fontScale;
  const bold = useBoldText();
  const keyOf = (kind: string, text: string) => `${kind}|${size}|${bold}|${text}`;
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const titleWords = title.split(/\s+/u).filter((word) => word !== '');
  const leftWords = !cancels
    ? []
    : back == null
      ? [cancelLabel ?? t('frame.cancel')]
      : [back, t('frame.back')];
  const groups = [
    { kind: 'm', weight: 'medium', texts: leftWords },
    {
      kind: 's',
      weight: 'semibold',
      texts: verb == null ? [] : [verb.label, verb.busyLabel].filter((text) => text != null),
    },
    { kind: 'b', weight: 'bold', texts: [...titleWords, title] },
  ] as const;
  const known =
    width > 0 &&
    groups.every(({ kind, texts }) => texts.every((text) => measured[keyOf(kind, text)] != null));
  const widthOf = (kind: string, text: string) => measured[keyOf(kind, text)] ?? 0;
  const words = titleWords.map((word) => widthOf('b', word));
  const space =
    words.length > 1
      ? (widthOf('b', title) - words.reduce((sum, word) => sum + word, 0)) / (words.length - 1)
      : 0;
  const lefts =
    leftWords.length === 0
      ? [tokens.sizeHit]
      : back == null
        ? leftWords.map((word) => buttonWidth(widthOf('m', word)))
        : leftWords.map((word) => backWidth(widthOf('m', word), fontScale));
  const verbWidth =
    verb == null
      ? 0
      : buttonWidth(
          widthOf('s', verbLabel ?? verb.label) + (turning ? BUSY_MARK + tokens.spaceXs : 0),
        );
  const pixelRatio = Platform.OS === 'android' ? PixelRatio.get() : undefined;
  const { form, at } = known
    ? headerForm({ width, lefts, verb: verbWidth, words, space, pixelRatio })
    : { form: 'row' as const, at: 0 };
  const titleSize =
    form === 'row' ? size : titleOnItsRow(fontScale, Math.max(...words), width, pixelRatio);
  const leftWord = leftWords[at] ?? leftWords[0];

  const leftSide =
    leftWord == null ? (
      <View style={styles.empty} />
    ) : (
      <Pressable
        onPress={onCancel}
        disabled={waits}
        style={({ pressed }) => [
          styles.button,
          back != null && styles.buttonBack,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={back ?? leftWord}
        accessibilityState={waits ? { disabled: true } : undefined}
        testID={cancelTestID}
      >
        {back != null && (
          <Glyph
            name="back"
            size={BACK_GLYPH * fontScale}
            ink={tokens.colorAccentText}
            weight={2.4}
          />
        )}
        <Text
          size={size}
          weight="medium"
          allowFontScaling={false}
          accessible={false}
          style={waits ? styles.waiting : styles.accent}
        >
          {leftWord}
        </Text>
      </Pressable>
    );
  const verbSide =
    verb == null ? null : (
      <Pressable
        onPress={verb.on ? () => verb.onPress(sendingSaid) : undefined}
        disabled={!verb.on}
        style={({ pressed }) => [
          styles.button,
          turning && styles.buttonBusy,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={sendingName(
          Platform.OS,
          verb.label,
          verb.busy === true ? verb.busyLabel : undefined,
        )}
        accessibilityState={{ disabled: !verb.on, busy: verb.busy === true }}
        testID={verb.testID}
      >
        {turning && <TurningMark side={BUSY_MARK} />}
        <Text
          size={size}
          weight="semibold"
          allowFontScaling={false}
          accessible={false}
          style={{
            color: turning
              ? tokens.colorInkSecondary
              : !verb.on
                ? tokens.colorInkTertiary
                : verb.removes === true
                  ? tokens.colorBroken
                  : tokens.colorAccentText,
          }}
        >
          {verbLabel}
        </Text>
      </Pressable>
    );
  const heading = (
    <Text
      ref={titleRef}
      size={titleSize}
      weight="bold"
      allowFontScaling={false}
      accessibilityRole="header"
      style={form === 'row' ? styles.titleCentred : styles.titleStart}
    >
      {title}
    </Text>
  );
  const rows: Record<typeof form, ReactNode> = {
    row: (
      <View style={styles.row}>
        {leftSide}
        <View style={styles.slot} pointerEvents="none">
          {heading}
        </View>
        {verbSide}
      </View>
    ),
    under: (
      <>
        <View style={[styles.row, styles.apart]}>
          {leftSide}
          {verbSide}
        </View>
        <View style={[styles.titleRow, styles.titleUnder]} pointerEvents="none">
          {heading}
        </View>
      </>
    ),
    stacked: (
      <>
        <View style={styles.row}>{leftSide}</View>
        <View style={[styles.titleRow, styles.titleBetween]} pointerEvents="none">
          {heading}
        </View>
        <View style={[styles.row, styles.end]}>{verbSide}</View>
      </>
    ),
  };

  return (
    <View
      style={styles.nav}
      accessibilityElementsHidden={quiet}
      importantForAccessibility={quiet ? 'no-hide-descendants' : 'auto'}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      testID={`focus.header.${form}`}
    >
      {/* Only words not yet measured: Android puts a hidden text's words in its window's events, and TalkBack named a new screen "Turn" by one (sc-11032). */}
      {groups.map(({ kind, weight, texts }) => (
        <MeasuredWords
          key={kind}
          words={texts.filter((text) => measured[keyOf(kind, text)] == null)}
          size={size}
          weight={weight}
          allowFontScaling={false}
          onWidth={(text, value) => {
            const key = keyOf(kind, text);
            setMeasured((now) => (now[key] === value ? now : { ...now, [key]: value }));
          }}
        />
      ))}
      {rows[form]}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  row: {
    minHeight: NAV_LEAST - 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: NAV_SIDE,
    // The nav's border is its 52nd point, as on main: 44 tall buttons and this padding fill the other 51.
    paddingVertical: (NAV_LEAST - 1 - tokens.sizeHit) / 2,
  },
  apart: { justifyContent: 'space-between' },
  end: { justifyContent: 'flex-end' },
  slot: {
    flex: 1,
    minWidth: 0,
    marginHorizontal: tokens.spaceXxs,
    paddingVertical: tokens.spaceSm,
    alignItems: 'center',
  },
  titleRow: { paddingHorizontal: TITLE_ROW_SIDE },
  titleUnder: { paddingBottom: tokens.spaceLg },
  titleBetween: { paddingBottom: tokens.spaceXxs },
  titleCentred: { textAlign: 'center' },
  titleStart: { textAlign: 'left' },
  empty: { width: tokens.sizeHit, height: tokens.sizeHit },
  button: {
    minHeight: tokens.sizeHit,
    minWidth: tokens.sizeHit,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: NAV_BUTTON_SIDE,
  },
  buttonBack: { gap: tokens.spaceHair, paddingLeft: 6 },
  buttonBusy: { gap: tokens.spaceXs },
  accent: { color: tokens.colorAccentText },
  waiting: { color: tokens.colorInkTertiary },
  pressed: { opacity: tokens.opacityPressed },
});
