import { type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { TextField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { useWholeWords } from '../Title.tsx';

export const HEAD_SCROLLS_FROM = 1.35;
const INPUT_LINES = 4;
const INPUT_LINES_LARGE = 2;
const TITLE = 18;
const ACTION = 15;

export function AssistantHeader({
  fontScale,
  grabber,
  title,
  titleLabel,
  knows,
  closeLabel,
  restartLabel,
  onClose,
  restart,
  restartable,
}: {
  fontScale: number;
  grabber: ReactNode;
  title: Ref<TextHandle>;
  titleLabel: string;
  knows: string;
  closeLabel: string;
  restartLabel: string;
  onClose: () => void;
  restart: () => void;
  restartable: boolean;
}) {
  const large = fontScale >= HEAD_SCROLLS_FROM;
  const titleWords = useWholeWords(TITLE, TITLE * fontScale, [titleLabel], { weight: 'bold' });
  const startWords = useWholeWords(ACTION, ACTION * fontScale, [restartLabel], {
    weight: 'semibold',
  });
  const startAgain = restartable && (
    <TextAction
      label={restartLabel}
      onPress={restart}
      wraps={large}
      maxFontSizeMultiplier={large ? startWords.maxFontSizeMultiplier : undefined}
      testID="assistant.startAgain"
    />
  );
  return (
    <View style={[styles.head, large && styles.headInTalk]}>
      {grabber}
      <View style={[styles.headRow, large && styles.headRowLarge]}>
        <View style={styles.mark}>
          <Glyph name="sparkle" size={20} ink={tokens.colorAccentText} weight={2} />
        </View>
        <View
          style={styles.titles}
          onLayout={
            large
              ? (event) => {
                  titleWords.room(event.nativeEvent.layout.width);
                  startWords.room(event.nativeEvent.layout.width);
                }
              : undefined
          }
        >
          {large && titleWords.measure}
          {large && restartable && startWords.measure}
          <Text
            ref={title}
            size={TITLE}
            weight="bold"
            accessibilityRole="header"
            maxFontSizeMultiplier={large ? titleWords.maxFontSizeMultiplier : undefined}
            style={[styles.title, styles.ink]}
          >
            {titleLabel}
          </Text>
          <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
            {knows}
          </Text>
          {large && <View style={styles.start}>{startAgain}</View>}
        </View>
        {!large && startAgain}
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          testID="assistant.close"
        >
          <Glyph name="x" size={20} ink={tokens.colorInk} weight={2.2} />
        </Pressable>
      </View>
    </View>
  );
}

export function AssistantForm({
  large,
  input,
  value,
  onChangeText,
  label,
  action,
}: {
  large: boolean;
  input: Ref<TextInputInstance>;
  value: string;
  onChangeText: (value: string) => void;
  label: string;
  action: ReactNode;
}) {
  return (
    <View style={large ? styles.formLarge : styles.form}>
      <TextField
        ref={input}
        value={value}
        onChangeText={onChangeText}
        placeholder={label}
        accessibilityLabel={label}
        grows={value === '' ? true : large ? INPUT_LINES_LARGE : INPUT_LINES}
        style={large ? styles.inputLarge : styles.input}
        testID="assistant.input"
      />
      <View style={styles.send}>{action}</View>
    </View>
  );
}

export function StopSquare({ filled }: { filled: boolean }) {
  return <View style={filled ? styles.squareFilled : styles.squareOutline} />;
}

export function StopPill({
  label,
  onPress,
  ref,
}: {
  label: string;
  onPress: () => void;
  ref: Ref<ViewInstance>;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="assistant.stop"
    >
      <StopSquare filled />
      <Text size={16} weight="semibold" accessible={false} style={styles.ink}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  small: { lineHeight: 14.5 * 1.4 },
  pressed: { opacity: tokens.opacityPressed },
  start: { alignItems: 'flex-start' },
  head: {
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  headInTalk: { paddingHorizontal: 0 },
  headRowLarge: { alignItems: 'flex-start' },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  titles: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  title: { lineHeight: 18 * 1.25 },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.spaceSm },
  formLarge: { gap: tokens.spaceSm },
  send: { alignSelf: 'flex-end' },
  input: { flex: 1, minWidth: 0 },
  inputLarge: { alignSelf: 'stretch' },
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.radiusPill,
    paddingVertical: tokens.spaceXs,
    paddingLeft: 14,
    paddingRight: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  squareFilled: { width: 10, height: 10, borderRadius: 2, backgroundColor: tokens.colorInk },
  squareOutline: {
    width: 9,
    height: 9,
    borderRadius: 2,
    borderWidth: 1.5,
    borderColor: tokens.colorInkSecondary,
  },
});
