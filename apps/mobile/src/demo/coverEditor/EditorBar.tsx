import { type ReactNode, type RefObject, useLayoutEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { TurningMark } from '../../components/Summary.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import {
  HEADER_TEXT,
  NAV_LEAST,
  PILL_TEXT,
  type HeaderForm,
  titleOnItsRow,
} from '../../layout/focusedHeader.ts';
import { sendingName } from '../../kit/readOut.ts';
import { useBoldText } from '../../theme/boldText.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { LOOK, jewelled } from './CoverEditorKit.tsx';
import { PILL_SIDE, editorBar, pillAcross } from './coverEditorRules.ts';
import { useCoverWords } from './CoverSpeech.tsx';

const SIDE = 20;
const BESIDE = 16;
const PILL_LEAST = 36;
const PILL_OVER = 8;
const PILL_LINE = 1.2;
const ROW_LEAST = NAV_LEAST - 1;

export interface PillVerb {
  label: string;
  /** Heard in place of the label. */
  says?: string | undefined;
  /** The least the pill is across, where its word needs less. */
  least?: number;
  on: boolean;
  /** Its name while its request is out, when the pill turns and waits. */
  busy: string | null;
  hint?: string | undefined;
  onPress: () => void;
  testID: string;
}

export function BarTitle({
  ref,
  nativeID,
  size,
  centred = false,
  said,
  children,
}: {
  ref?: RefObject<TextHandle | null> | undefined;
  nativeID?: string;
  size: number;
  centred?: boolean;
  said?: string | undefined;
  children: string;
}) {
  return (
    <Words
      ref={ref}
      nativeID={nativeID}
      size={size}
      weight="bold"
      allowFontScaling={false}
      accessible
      accessibilityRole="header"
      accessibilityLabel={said}
      style={centred && styles.centred}
    >
      {children}
    </Words>
  );
}

/** The bar over Cover photo and Crop photo, its verb a filled pill, in the first of the app's three header forms that keeps every word whole. */
export function EditorBar({
  title: name,
  titleRef,
  named,
  about,
  verb,
  waits = false,
  least,
  onCancel,
  onTitleGoes,
  beside,
  hidden = false,
  testID,
}: {
  title: string;
  titleRef?: RefObject<TextHandle | null>;
  /** Which event it is about, over the title and read after it. It goes with the title. */
  named?: ((centred: boolean) => ReactNode) | undefined;
  /** Which event it is about where the page names it elsewhere: said with the title, as one. */
  about?: string | undefined;
  verb: PillVerb;
  /** Cancel waits too, until a save that is out has its answer. */
  waits?: boolean;
  least: number;
  onCancel: () => void;
  /** Takes the title, at the size given, while the bar needs three rows; null once the bar has it back. */
  onTitleGoes?: ((size: number | null) => void) | undefined;
  /** Stands at the end of Cancel's row while the bar needs three rows, where there is room for it. */
  beside?: { across: number; drawn: ReactNode } | null | undefined;
  hidden?: boolean;
  testID: string;
}) {
  const W = useCoverWords();
  const { fontScale } = useWindowDimensions();
  const scale = useTextScale();
  const bold = useBoldText();
  const [width, setWidth] = useState(0);
  const titleWords = name.split(' ');
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const groups = [
    { weight: 'regular', size: HEADER_TEXT, texts: [W.cancel] },
    { weight: 'semibold', size: PILL_TEXT, texts: [verb.label] },
    { weight: 'bold', size: HEADER_TEXT, texts: [...titleWords, name] },
  ] as const;
  const keyOf = (text: string) => `${scale}|${bold}|${text}`;
  const widthOf = (text: string) => measured[keyOf(text)] ?? 0;
  const known =
    width > 0 && groups.every(({ texts }) => texts.every((text) => measured[keyOf(text)] != null));
  const words = titleWords.map(widthOf);
  const cancel = widthOf(W.cancel);
  const pill = pillAcross(widthOf(verb.label), verb.least);
  const turns = verb.busy != null;
  const { form, even } = known
    ? editorBar({
        width,
        cancel,
        pill,
        words,
        space: widthOf(name) - words.reduce((sum, word) => sum + word, 0),
      })
    : { form: 'row' as const, even: true };
  const side = even && { minWidth: Math.max(cancel, pill) };
  const grown = scale / fontScale;
  // A pill whose words take a second line keeps the corner of one, clear of its first letters.
  const corner = Math.max(PILL_LEAST, PILL_TEXT * PILL_LINE * scale + 2 * PILL_OVER) / 2;
  const titleSize =
    form === 'row'
      ? HEADER_TEXT * fontScale
      : titleOnItsRow(scale, Math.max(...words), width) / grown;

  const ids = {
    cancel: `${testID}.cancels`,
    title: `${testID}.titled`,
    named: `${testID}.named`,
    verb: `${testID}.finishes`,
  };
  const event = named != null && <View nativeID={ids.named}>{named(form === 'row')}</View>;
  const goes = form === 'stacked' ? onTitleGoes : undefined;
  useLayoutEffect(() => {
    goes?.(titleSize);

    return () => goes?.(null);
  }, [goes, titleSize]);

  const title = (
    <BarTitle
      ref={titleRef}
      nativeID={ids.title}
      size={titleSize}
      centred={form === 'row'}
      said={about == null ? undefined : `${name}. ${about}`}
    >
      {name}
    </BarTitle>
  );
  const cancels = (
    <Pressable
      nativeID={ids.cancel}
      onPress={onCancel}
      disabled={waits}
      style={({ pressed }) => [styles.cancel, side, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={W.cancel}
      accessibilityState={waits ? { disabled: true } : undefined}
      testID={`${testID}.cancel`}
    >
      <Words
        size={HEADER_TEXT * fontScale}
        allowFontScaling={false}
        ink={waits ? tokens.colorInkTertiary : tokens.colorAccent}
      >
        {W.cancel}
      </Words>
    </Pressable>
  );
  const finishes = (
    <Pressable
      nativeID={ids.verb}
      onPress={verb.onPress}
      disabled={!verb.on || turns}
      style={({ pressed }) => [styles.pillTarget, side, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={sendingName(Platform.OS, verb.says ?? verb.label, verb.busy ?? undefined)}
      accessibilityHint={verb.hint}
      accessibilityState={{ disabled: !verb.on || turns, busy: turns }}
      testID={verb.testID}
    >
      <View
        style={[
          styles.pill,
          { minWidth: verb.least, borderRadius: corner },
          verb.on && !turns ? jewelled('violet', 12) : styles.pillOff,
        ]}
      >
        <Words
          size={PILL_TEXT * fontScale}
          line={PILL_LINE}
          weight="semibold"
          allowFontScaling={false}
          ink={verb.on ? tokens.colorInkOnDark : tokens.colorInkSecondary}
          style={[styles.centred, turns && styles.unseen]}
        >
          {verb.label}
        </Words>
        {turns && (
          <View style={styles.turning}>
            <TurningMark side={16} />
          </View>
        )}
      </View>
    </Pressable>
  );
  const forms: Record<HeaderForm, ReactNode> = {
    row: (
      <>
        {named != null && <View style={styles.over}>{event}</View>}
        <View style={[styles.row, { minHeight: least }]}>
          {cancels}
          <View style={styles.slot} pointerEvents="none">
            {title}
          </View>
          {finishes}
        </View>
      </>
    ),
    under: (
      <>
        <View style={[styles.row, styles.apart]}>
          {cancels}
          {finishes}
        </View>
        <View style={styles.titleUnder} pointerEvents="none">
          {event}
          {title}
        </View>
      </>
    ),
    stacked: (
      <>
        <View style={[styles.row, styles.apart]}>
          {cancels}
          {beside != null && cancel + BESIDE + beside.across <= width - 2 * SIDE && beside.drawn}
        </View>
        {goes == null ? (
          <View style={styles.titleBetween} pointerEvents="none">
            {event}
            {title}
          </View>
        ) : (
          <View style={styles.between} />
        )}
        <View style={[styles.row, styles.end]}>{finishes}</View>
      </>
    ),
  };

  return (
    <View
      style={styles.bar}
      experimental_accessibilityOrder={
        named == null || goes != null ? undefined : [ids.cancel, ids.title, ids.named, ids.verb]
      }
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      testID={`${testID}.bar.${form}`}
    >
      {groups.map(({ weight, size, texts }) => (
        <MeasuredWords
          key={weight}
          words={texts.filter((text) => measured[keyOf(text)] == null)}
          size={size * scale}
          weight={weight}
          allowFontScaling={false}
          onWidth={(text, value) => {
            const key = keyOf(text);
            setMeasured((now) => (now[key] === value ? now : { ...now, [key]: value }));
          }}
        />
      ))}
      {forms[form]}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: LOOK.page },
  row: {
    minHeight: ROW_LEAST,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIDE,
    paddingVertical: (ROW_LEAST - tokens.sizeHit) / 2,
  },
  apart: { justifyContent: 'space-between' },
  end: { justifyContent: 'flex-end' },
  over: { paddingTop: tokens.spaceXxs, paddingHorizontal: SIDE, marginBottom: -tokens.spaceXxs },
  slot: { flex: 1, minWidth: 0, marginHorizontal: BESIDE, alignItems: 'center' },
  centred: { textAlign: 'center' },
  titleUnder: { paddingHorizontal: SIDE, paddingBottom: tokens.spaceLg },
  between: { height: tokens.spaceXxs },
  titleBetween: { paddingHorizontal: SIDE, paddingBottom: tokens.spaceXxs },
  cancel: { minHeight: tokens.sizeHit, justifyContent: 'center', alignItems: 'flex-start' },
  pillTarget: { minHeight: tokens.sizeHit, justifyContent: 'center', alignItems: 'flex-end' },
  pill: {
    minHeight: PILL_LEAST,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: PILL_SIDE,
    paddingVertical: PILL_OVER,
  },
  pillOff: { backgroundColor: LOOK.soft },
  unseen: { opacity: 0 },
  turning: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
});
