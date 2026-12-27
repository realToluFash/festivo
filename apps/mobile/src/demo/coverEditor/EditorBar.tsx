import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { TurningMark } from '../../components/Summary.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import {
  HEADER_TEXT,
  NAV_LEAST,
  PILL_TEXT,
  type HeaderForm,
  titleOnItsRow,
} from '../../layout/focusedHeader.ts';
import { useBoldText } from '../../theme/boldText.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { LOOK, jewelled } from './CoverEditorKit.tsx';
import { DONE_LEAST, DONE_SIDE, LAYER_BAR, doneAcross, editorBar } from './coverEditorRules.ts';
import { W } from './coverEditorWords.ts';

const SIDE = 20;
const BESIDE = 16;
const ROW_LEAST = NAV_LEAST - 1;
const TITLE_WORDS = W.editor.split(' ');

/** Crop photo's bar, in the first of the app's three header forms that keeps every word whole. */
export function EditorBar({
  live,
  sending,
  onDone,
  onCancel,
  hidden,
}: {
  live: boolean;
  sending: boolean;
  onDone: () => void;
  onCancel: () => void;
  hidden: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const scale = useTextScale();
  const bold = useBoldText();
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const groups = [
    { weight: 'regular', size: HEADER_TEXT, texts: [W.cancel] },
    { weight: 'semibold', size: PILL_TEXT, texts: [W.done] },
    { weight: 'bold', size: HEADER_TEXT, texts: [...TITLE_WORDS, W.editor] },
  ] as const;
  const keyOf = (text: string) => `${scale}|${bold}|${text}`;
  const widthOf = (text: string) => measured[keyOf(text)] ?? 0;
  const known =
    width > 0 && groups.every(({ texts }) => texts.every((text) => measured[keyOf(text)] != null));
  const words = TITLE_WORDS.map(widthOf);
  const cancel = widthOf(W.cancel);
  const done = doneAcross(widthOf(W.done));
  const { form, even } = known
    ? editorBar({
        width,
        cancel,
        done,
        words,
        space: widthOf(W.editor) - words.reduce((sum, word) => sum + word, 0),
      })
    : { form: 'row' as const, even: true };
  const side = even && { minWidth: Math.max(cancel, done) };
  const grown = scale / fontScale;
  const titleSize =
    form === 'row'
      ? HEADER_TEXT * fontScale
      : titleOnItsRow(scale, Math.max(...words), width) / grown;

  const title = (
    <Words
      size={titleSize}
      weight="bold"
      allowFontScaling={false}
      accessible
      accessibilityRole="header"
      style={form === 'row' && styles.centred}
    >
      {W.editor}
    </Words>
  );
  const cancels = (
    <Pressable
      onPress={onCancel}
      style={({ pressed }) => [styles.cancel, side, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={W.cancel}
      testID="demo.coverEditor.editor.cancel"
    >
      <Words size={HEADER_TEXT * fontScale} allowFontScaling={false} ink={tokens.colorAccent}>
        {W.cancel}
      </Words>
    </Pressable>
  );
  const finishes = (
    <Pressable
      onPress={onDone}
      disabled={!live || sending}
      style={({ pressed }) => [styles.doneTarget, side, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={sending ? W.uploading : W.done}
      accessibilityState={{ disabled: !live || sending, busy: sending }}
      testID="demo.coverEditor.editor.done"
    >
      <View style={[styles.done, live && !sending ? jewelled('violet', 12) : styles.doneOff]}>
        <Words
          size={PILL_TEXT * fontScale}
          line={1.2}
          weight="semibold"
          allowFontScaling={false}
          ink={live ? tokens.colorInkOnDark : tokens.colorInkSecondary}
          style={sending && styles.unseen}
        >
          {W.done}
        </Words>
        {sending && (
          <View style={styles.turning}>
            <TurningMark side={16} />
          </View>
        )}
      </View>
    </Pressable>
  );
  const forms: Record<HeaderForm, ReactNode> = {
    row: (
      <View style={[styles.row, styles.only]}>
        {cancels}
        <View style={styles.slot} pointerEvents="none">
          {title}
        </View>
        {finishes}
      </View>
    ),
    under: (
      <>
        <View style={[styles.row, styles.apart]}>
          {cancels}
          {finishes}
        </View>
        <View style={styles.titleUnder} pointerEvents="none">
          {title}
        </View>
      </>
    ),
    stacked: (
      <>
        <View style={styles.row}>{cancels}</View>
        <View style={styles.titleBetween} pointerEvents="none">
          {title}
        </View>
        <View style={[styles.row, styles.end]}>{finishes}</View>
      </>
    ),
  };

  return (
    <View
      style={styles.bar}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      testID={`demo.coverEditor.editor.bar.${form}`}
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
  only: { minHeight: LAYER_BAR },
  apart: { justifyContent: 'space-between' },
  end: { justifyContent: 'flex-end' },
  slot: { flex: 1, minWidth: 0, marginHorizontal: BESIDE, alignItems: 'center' },
  centred: { textAlign: 'center' },
  titleUnder: { paddingHorizontal: SIDE, paddingBottom: tokens.spaceLg },
  titleBetween: { paddingHorizontal: SIDE, paddingBottom: tokens.spaceXxs },
  cancel: { minHeight: tokens.sizeHit, justifyContent: 'center', alignItems: 'flex-start' },
  doneTarget: { minHeight: tokens.sizeHit, justifyContent: 'center', alignItems: 'flex-end' },
  done: {
    minWidth: DONE_LEAST,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: DONE_SIDE,
    paddingVertical: 8,
    borderRadius: tokens.radiusPill,
  },
  doneOff: { backgroundColor: LOOK.soft },
  unseen: { opacity: 0 },
  turning: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
});
