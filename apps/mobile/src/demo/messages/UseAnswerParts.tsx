import { type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertLine, ReadOutAlertLine } from '../../components/AlertLine.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { AnchoredMenu, TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { SheetBody } from '../guests/GuestEdit.tsx';
import { type PublishedPair, menuCeiling } from './UseAnswer.ts';
import type { AnswerPicker, Picker } from './useAnswerPicker.ts';
import type { AnswerWords } from './UseAnswerWords.ts';

const MENU_WIDTH = 420;
const FOCUS_AFTER_MS = 350;

function GoneLine({ words }: { words: string }) {
  useReadOut(words);

  return (
    <View style={styles.gone} testID="messages.useAnswer.gone">
      <View style={styles.goneMark}>
        <Glyph name="info" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <Text size={14} weight="medium" style={[styles.secondary, styles.grow, styles.goneWords]}>
        {words}
      </Text>
    </View>
  );
}

/** Above the action until the draft changes: the answer did not fit, or the last one is gone. */
export function AnswerNote({ use, onTop }: { use: AnswerPicker; onTop: (top: number) => void }) {
  if (use.note === 'over')
    return (
      <View onLayout={(event) => onTop(event.nativeEvent.layout.y)}>
        <ReadOutAlertLine text={use.words.over} testID="messages.useAnswer.over" />
      </View>
    );

  return use.note === 'gone' ? <GoneLine words={use.words.gone} /> : null;
}

/** The action on its own row above the box, and what it opens: a menu on the iPad, a sheet with Cancel on the phone. */
export function UseAnswer({
  use,
  field,
  button,
  under,
}: {
  use: AnswerPicker;
  /** From the action's foot up to the guest's name, which the menu leaves in view. */
  under: number | null;
  button: RefObject<ViewInstance | null>;
  field: RefObject<TextInputInstance | null>;
}) {
  const { words, picker, phone } = use;
  const first = useRef<ViewInstance>(null);
  const insets = useSafeAreaInsets();
  const top = menuCeiling({ at: use.at, under, top: insets.top });
  const body = picker != null && (
    <PickerBody
      picker={picker}
      words={words}
      phone={phone}
      shown={use.shown}
      first={first}
      onPick={use.pick}
      onAgain={use.again}
    />
  );

  return (
    <>
      <View style={styles.action}>
        <TextAction ref={button} label={words.use} onPress={use.open} testID="messages.useAnswer" />
      </View>
      {phone ? (
        <Sheet
          open={use.shown}
          onClose={use.close}
          scrimLabel={words.cancel}
          opener={field}
          testID="messages.useAnswer.sheet"
        >
          <SheetScrollView>
            <SheetBody
              title={words.use}
              close={words.cancel}
              onClose={use.close}
              closeTestID="messages.useAnswer.cancel"
            >
              <View>{body}</View>
            </SheetBody>
          </SheetScrollView>
        </Sheet>
      ) : (
        <SafeAreaInsetsContext.Provider value={{ ...insets, top }}>
          <AnchoredMenu
            at={use.at}
            onClose={use.close}
            opener={field}
            first={first}
            width={MENU_WIDTH}
            align="start"
            // No room under the action, so it always opens upwards and the draft stays in view.
            floor={use.at?.top ?? null}
            testID="messages.useAnswer.menu"
          >
            {body}
          </AnchoredMenu>
        </SafeAreaInsetsContext.Provider>
      )}
    </>
  );
}

function PickerBody({
  picker,
  words,
  phone,
  shown,
  first,
  onPick,
  onAgain,
}: {
  picker: Picker;
  words: AnswerWords;
  phone: boolean;
  shown: boolean;
  first: RefObject<ScreenReaderTarget | null> & Ref<ViewInstance>;
  onPick: (pair: PublishedPair) => void;
  onAgain: () => void;
}) {
  const [lit, setLit] = useState(0);
  const { kind } = picker;

  useEffect(() => {
    if (!shown || kind === 'loading') return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(first.current), FOCUS_AFTER_MS);

    return () => clearTimeout(later);
  }, [shown, kind, first]);

  if (picker.kind === 'loading')
    return (
      <View
        ref={first}
        style={[styles.loading, !phone && styles.inMenu]}
        accessible
        accessibilityLabel={words.loading}
        accessibilityState={{ busy: true }}
        testID="messages.useAnswer.loading"
      >
        <ActivityIndicator size="small" color={tokens.colorInkSecondary} />
        <Text size={15} weight="medium" style={[styles.secondary, styles.grow]}>
          {words.loading}
        </Text>
      </View>
    );

  if (picker.kind === 'failed')
    return (
      <View style={[styles.failed, !phone && styles.inMenu]} testID="messages.useAnswer.failed">
        <AlertLine text={words.failed} />
        <View style={phone ? undefined : styles.ring}>
          <Pill
            ref={first}
            label={words.tryAgain}
            kind="secondary"
            full={phone}
            height={phone ? 48 : tokens.sizeHit}
            onPress={onAgain}
            testID="messages.useAnswer.again"
          />
        </View>
      </View>
    );

  return (
    <View style={phone ? styles.sheetRows : styles.menuRows}>
      {picker.pairs.map((pair, index) => (
        <Pressable
          key={pair.question}
          ref={index === 0 ? first : undefined}
          onPress={() => onPick(pair)}
          onFocus={() => setLit(index)}
          style={({ pressed }) => [
            styles.row,
            !phone && lit === index && styles.rowLit,
            pressed && styles.rowPressed,
          ]}
          accessibilityRole={phone ? 'button' : 'menuitem'}
          accessibilityLabel={pair.question}
          accessibilityHint={pair.answer}
          testID={`messages.useAnswer.${index}`}
        >
          <Text size={16} weight="semibold" accessible={false} style={styles.question}>
            {pair.question}
          </Text>
          <Text
            size={14}
            weight="medium"
            accessible={false}
            numberOfLines={2}
            style={[styles.secondary, styles.answer]}
          >
            {pair.answer}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  action: { alignSelf: 'flex-start' },
  gone: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  goneMark: { paddingTop: tokens.spaceHair },
  goneWords: { lineHeight: 14 * 1.4 },
  inMenu: { paddingHorizontal: 22, paddingVertical: tokens.spaceMd },
  loading: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  failed: { gap: tokens.spaceMd },
  ring: {
    alignSelf: 'flex-start',
    marginLeft: -tokens.spaceXxs,
    padding: 2,
    borderWidth: 2,
    borderRadius: tokens.sizeHit,
    borderColor: tokens.colorAccent,
  },
  menuRows: { paddingHorizontal: tokens.spaceXs },
  sheetRows: { marginHorizontal: -tokens.spaceMd },
  row: {
    minHeight: tokens.sizeHit,
    gap: tokens.spaceHair,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceSm,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: tokens.radiusRow,
  },
  rowLit: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorInset },
  rowPressed: { backgroundColor: tokens.colorInset },
  question: { lineHeight: 16 * 1.35 },
  answer: { lineHeight: 14 * 1.4 },
});
