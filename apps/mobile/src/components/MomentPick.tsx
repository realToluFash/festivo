import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { formatEventDate, formatWallClock, formatWallDay } from '@soirely/domain';
import { type Ref, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
  type ViewInstance,
} from 'react-native';

import { BOX_FIELD, BOX_FIELD_LIT } from './boxField.ts';
import {
  CONTROL_TEXT_SIZE,
  fieldStyles,
  focusEdge,
  TextField,
  type TextFieldProps,
  useDrawnSize,
} from './Field.tsx';
import { grownAsOneLine } from './grownField.ts';
import { moveScreenReaderFocus, type ScreenReaderTarget } from './screenReaderFocus.ts';
import { TapPressable } from './TapPressable.tsx';
import { Text } from './Text.tsx';
import { CappedWholeWords } from './Title.tsx';
import { pickedInto, pickerValue } from '../kit/eventForm.ts';
import { weight } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { useTranslation } from 'react-i18next';
import { Pill } from './SettingsParts.tsx';

export interface Picking {
  title: string;
  mode: 'date' | 'time';
  field: { date: string; time: string };
  take: (next: { date: string; time: string }) => void;
}

/** Android's own dialog; on iOS the layer below, drawn in the window that is up. */
export function pick(picking: Picking, hold: (picking: Picking) => void): void {
  if (Platform.OS === 'android') {
    DateTimePickerAndroid.open({
      value: pickerValue(picking.field.date, picking.field.time, new Date()),
      mode: picking.mode,
      is24Hour: true,
      timeZoneName: 'UTC',
      onChange: (event, picked) => {
        if (event.type === 'set' && picked != null)
          picking.take(pickedInto(picking.mode, picked, picking.field));
      },
    });
    return;
  }
  hold(picking);
}

let opener: { current: ScreenReaderTarget | null } | null = null;

/** The button that opened the picker, which gets the screen reader's focus back when the card closes (sc-22146). Kept as its ref, read once the card has gone: an empty box is replaced by the filled one, a new view, when the pick lands. iOS only, as Android's dialog has no card to close. */
export function rememberOpener(ref: { current: ScreenReaderTarget | null }): void {
  if (Platform.OS !== 'android') opener = ref;
}

/** The calendar or the clock in a card over the screen, as main's picker sheet has it, with Done. */
export function PickerLayer({
  picking,
  locale,
  onClose,
}: {
  picking: Picking;
  locale: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [held, setHeld] = useState(() =>
    pickerValue(picking.field.date, picking.field.time, new Date()),
  );
  const done = () => {
    picking.take(pickedInto(picking.mode, held, picking.field));
    onClose();
  };

  useEffect(
    () => () => {
      const back = opener;
      opener = null;
      // The card's own view is still on screen at this point; the button answers once it has gone.
      setTimeout(() => moveScreenReaderFocus(back?.current ?? null), 300);
    },
    [],
  );

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={done}
        accessibilityRole="button"
        accessibilityLabel={t('eventForm.pickerDone')}
      />
      <View style={styles.card} accessibilityViewIsModal onAccessibilityEscape={done}>
        <Text size={18} weight="bold" accessibilityRole="header">
          {picking.title}
        </Text>
        <DateTimePicker
          value={held}
          mode={picking.mode}
          display={picking.mode === 'date' ? 'inline' : 'spinner'}
          timeZoneName="UTC"
          locale={locale}
          onChange={(_event, picked) => picked != null && setHeld(picked)}
        />
        <Pill label={t('eventForm.pickerDone')} onPress={done} testID="events.pick.done" />
      </View>
    </View>
  );
}

/** A date or a time as a box to tap, as main's form draws them: the date with its year, the time 24-hour, or the empty box when none is chosen. */
export function MomentBox({
  label,
  mode,
  value,
  locale,
  year = true,
  width,
  height = 52,
  wrong = false,
  line = null,
  grown = false,
  onPress,
  tapOnly = false,
  ref,
  testID,
}: {
  label: string;
  mode: 'date' | 'time';
  value: string;
  locale: string;
  year?: boolean;
  width?: number;
  height?: number;
  wrong?: boolean;
  /** Read after the box while it is wrong: the line under it. */
  line?: string | null;
  /** Its words grow up to the page title's size and step down rather than break, the box growing with them (sc-75213). */
  grown?: boolean;
  onPress: () => void;
  /** In a list that scrolls, a touch that moved it opens nothing (sc-75211). */
  tapOnly?: boolean;
  ref?: Ref<ViewInstance>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const Press = tapOnly ? TapPressable : Pressable;
  const words =
    value === ''
      ? ''
      : mode === 'time'
        ? formatWallClock(value, locale)
        : year
          ? formatEventDate(`${value}T12:00:00Z`, 'UTC', locale)
          : formatWallDay(value, locale);
  const tall = height > tokens.sizeHit;
  const inside = (tall ? tokens.spacePillEnd : tokens.spaceLg) - (wrong ? 2 : 1.5);
  const [room, setRoom] = useState(0);

  return (
    <Press
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [
        styles.box,
        {
          minHeight: height,
          paddingHorizontal: inside,
          borderRadius: tall ? tokens.radiusInset : tokens.radiusRow,
        },
        width == null ? styles.grow : { width },
        wrong && styles.wrong,
        grown && styles.grown,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${words === '' ? t('eventForm.notChosen') : words}`}
      {...(wrong && line != null ? { accessibilityHint: line } : {})}
      testID={testID}
    >
      {grown ? (
        <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
          <CappedWholeWords
            size={tall ? 16 : 15}
            weight="medium"
            accessible={false}
            style={styles.figures}
            room={room}
          >
            {words}
          </CappedWholeWords>
        </View>
      ) : (
        <Text size={tall ? 16 : 15} weight="medium" accessible={false} style={styles.figures}>
          {words}
        </Text>
      )}
    </Press>
  );
}

/** A typed field in the event's own box, as tall and as round as the date and time boxes beside it. With `grows` it wraps, drawn by a box without it's own rules, so at one line it is that box at every text size. */
export function BoxField({
  wrong = false,
  grows,
  accessibilityLabel,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps & { accessibilityLabel: string }) {
  const [focused, setFocused] = useState(false);
  const own: StyleProp<TextStyle> = [styles.field, (focused || wrong) && styles.fieldLit];
  const { scale } = useDrawnSize(own, rest.maxFontSizeMultiplier);
  const box: TextStyle =
    StyleSheet.flatten([fieldStyles.input, focusEdge(focused, wrong), own]) ?? {};

  return (
    <TextField
      {...rest}
      multiline={grows != null || rest.multiline}
      accessibilityLabel={accessibilityLabel}
      wrong={wrong}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        own,
        grows != null &&
          grownAsOneLine(
            grows === true ? undefined : grows,
            {
              minHeight: Number(box.minHeight),
              borderWidth: box.borderWidth ?? 0,
              paddingVertical: Number(box.paddingVertical),
              fontSize: box.fontSize ?? CONTROL_TEXT_SIZE,
            },
            scale,
            Platform.OS,
          ),
      ]}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  figures: { fontVariant: ['tabular-nums'] },
  scrim: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spaceXxl,
    backgroundColor: tokens.scrimDialog,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    gap: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
  },
  box: {
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  wrong: { borderWidth: 2, borderColor: tokens.colorBroken },
  grown: { paddingVertical: tokens.spaceXs },
  field: { ...BOX_FIELD, ...weight('medium') },
  fieldLit: BOX_FIELD_LIT,
});
