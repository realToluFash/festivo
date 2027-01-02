import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoxField } from '../../components/MomentPick.tsx';
import { Text } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import type { ListScroll } from './useListScroll.ts';

const READING_COLUMN = 600;
const TABLET = 700;

/** The form around a list: the field before it, and what stands in for its save. */
export function ListPage({
  form,
  field,
  scroll: { scroll, onScrolled, onTouched },
  still = false,
  draft,
  onSave,
  children,
}: {
  form: string;
  field: { label: string; value: string };
  scroll: ListScroll;
  still?: boolean;
  draft: string;
  onSave: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tablet = width >= TABLET;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior="padding"
      enabled={Platform.OS === 'android'}
    >
      <ScrollView
        ref={scroll}
        style={styles.screen}
        contentContainerStyle={{
          paddingTop: insets.top,
          paddingBottom: insets.bottom + tokens.space3xl,
        }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        scrollEnabled={!still}
        scrollEventThrottle={16}
        onScroll={(event) => onScrolled(event.nativeEvent.contentOffset.y)}
        onScrollBeginDrag={onTouched}
        testID="demo.repeatingList.scroll"
      >
        <NavBar />
        <View style={[styles.form, tablet && styles.formTablet]}>
          <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
            {`${form} · ${tablet ? 'iPad' : 'phone'}, ${Math.round(width)} wide`}
          </Text>
          <View style={styles.context}>
            <Text size={15} weight="semibold">
              {field.label}
            </Text>
            <BoxField value={field.value} editable={false} accessibilityLabel={field.label} />
          </View>
          {children}
          <DemoOnly title="Stands in for the form’s own save and leave. Sample data only; nothing is saved or sent.">
            <Pressable
              onPress={onSave}
              style={({ pressed }) => [styles.step, pressed && styles.pressed]}
              accessibilityRole="button"
              testID="demo.repeatingList.save"
            >
              <Text size={tokens.typeSmall.size} weight="semibold">
                Save the form
              </Text>
            </Pressable>
            <Text
              size={tokens.typeSmall.size}
              style={styles.secondary}
              testID="demo.repeatingList.draft"
            >
              {draft}
            </Text>
          </DemoOnly>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorInset },
  form: {
    width: '100%',
    gap: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingVertical: tokens.spaceLg,
  },
  formTablet: {
    maxWidth: READING_COLUMN + 2 * tokens.space5xl,
    alignSelf: 'center',
    paddingHorizontal: tokens.space5xl,
  },
  context: { gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  step: {
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
    backgroundColor: tokens.colorCard,
  },
  pressed: { opacity: tokens.opacityPressed },
});
