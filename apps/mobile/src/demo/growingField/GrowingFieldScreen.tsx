import { COVER_DESCRIPTION_MAXIMUM } from '@soirely/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventField, NoteBox } from '../../components/EventEdits.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { Text } from '../../components/Text.tsx';
import { NOTE_SHORTEST } from '../../kit/noteBox.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import {
  type FieldValues,
  type GrowingFieldKey,
  type GrowingState,
  SAMPLE,
  START_HEIGHT,
  focusedIn,
  heightWord,
  valuesOf,
} from './growingFieldRules.ts';

/** The form's column on an iPad, as New event's today: the shell around it is sc-190515's. */
const FORM_WIDTH = 560;
const TABLET = 700;

/** New event's growing fields as sc-190498 proposes them: Host 1 and Describe the image start at one line, as tall as Event name, and centre that line; Arrival note starts tall and keeps its words at the top. */
export function GrowingFieldScreen({ state }: { state: GrowingState }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [values, setValues] = useState<FieldValues>(() => valuesOf(state));
  const [heights, setHeights] = useState<Partial<Record<GrowingFieldKey, number>>>({});
  const focus = focusedIn(state);
  const tablet = window.width >= TABLET;
  const oneLine = heights.name;
  const startOf = (key: GrowingFieldKey) =>
    START_HEIGHT[key] === 'tall' ? NOTE_SHORTEST : oneLine;
  const set = (key: GrowingFieldKey) => (next: string) =>
    setValues((was) => ({ ...was, [key]: next }));
  const measured = (key: GrowingFieldKey) => (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setHeights((was) => (was[key] === height ? was : { ...was, [key]: height }));
  };
  const count = [...values.describe].length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      testID="demo.growingField.scroll"
    >
      <NavBar />
      <View style={[styles.form, tablet && styles.formTablet]}>
        <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
          {`${t('eventForm.title')} · ${tablet ? 'iPad' : 'phone'}, ${Math.round(window.width)} wide`}
        </Text>

        <EventField label={t('eventForm.name')}>
          <BoxField
            onLayout={measured('name')}
            value={values.name}
            onChangeText={set('name')}
            accessibilityLabel={t('eventForm.name')}
            testID="demo.growingField.name"
          />
        </EventField>

        <View style={styles.group}>
          <Text size={tokens.typeBody.size} weight="semibold" accessibilityRole="header">
            {t('eventHosts.heading')}
          </Text>
          <Text size={14} weight="semibold">
            {t('eventHosts.label', { position: 1 })}
          </Text>
          <BoxField
            onLayout={measured('host')}
            value={values.host}
            onChangeText={set('host')}
            grows
            scrollEnabled={false}
            submitBehavior="blurAndSubmit"
            autoCapitalize="words"
            autoCorrect={false}
            autoFocus={focus === 'host'}
            accessibilityLabel={t('eventHosts.label', { position: 1 })}
            testID="demo.growingField.host"
          />
        </View>

        <View style={styles.group}>
          <View style={styles.photo} accessible accessibilityLabel="Cover photo chosen">
            <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
              Cover photo chosen
            </Text>
          </View>
          <EventField label={t('eventCover.describe')} optional help={t('eventCover.describeHint')}>
            <BoxField
              onLayout={measured('describe')}
              value={values.describe}
              onChangeText={set('describe')}
              grows
              scrollEnabled={false}
              accessibilityLabel={`${t('eventCover.describe')} · ${t('eventForm.optional')}`}
              testID="demo.growingField.describe"
            />
          </EventField>
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.figures]}>
            {t('eventCover.describeCount', { count, most: COVER_DESCRIPTION_MAXIMUM })}
          </Text>
        </View>

        <EventField
          label={t('eventForm.arrivalNote')}
          optional
          help={t('eventForm.arrivalNoteHint')}
        >
          <NoteBox
            onLayout={measured('note')}
            value={values.note}
            onChangeText={set('note')}
            autoFocus={state === 'tall'}
            accessibilityLabel={`${t('eventForm.arrivalNote')} · ${t('eventForm.optional')}`}
            testID="demo.growingField.note"
          />
        </EventField>

        <DemoOnly title="Fill or clear the fields without typing. Sample words only; nothing is saved or sent.">
          <Step
            label="One line"
            onPress={() =>
              setValues((was) => ({ ...was, host: SAMPLE.host, describe: SAMPLE.describe }))
            }
            testID="demo.growingField.fill.one"
          />
          <Step
            label="Two lines"
            onPress={() =>
              setValues((was) => ({ ...was, host: SAMPLE.hostLong, describe: SAMPLE.describeLong }))
            }
            testID="demo.growingField.fill.two"
          />
          <Step
            label="Clear"
            onPress={() => setValues((was) => ({ ...was, host: '', describe: '', note: '' }))}
            testID="demo.growingField.clear"
          />
          <Step
            label="Note, three lines"
            onPress={() => setValues((was) => ({ ...was, note: SAMPLE.noteLong }))}
            testID="demo.growingField.fill.note"
          />
          <Text
            size={tokens.typeSmall.size}
            style={styles.secondary}
            testID="demo.growingField.heights"
          >
            {[
              `Event name: ${heights.name == null ? 'not measured yet' : `${Math.round(heights.name)} tall, the one-line height`}`,
              `Host 1 box: ${heightWord(heights.host ?? 0, startOf('host'))}`,
              `Describe the image box: ${heightWord(heights.describe ?? 0, startOf('describe'))}`,
              `Arrival note box: ${heightWord(heights.note ?? 0, startOf('note'))}`,
            ].join('\n')}
          </Text>
        </DemoOnly>
      </View>
    </ScrollView>
  );
}

function Step({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      accessibilityRole="button"
      testID={testID}
    >
      <Text size={tokens.typeSmall.size} weight="semibold">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorPage },
  form: {
    width: '100%',
    gap: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceLg,
  },
  formTablet: { maxWidth: FORM_WIDTH, alignSelf: 'center' },
  group: { gap: tokens.spaceSm },
  photo: {
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorAccentTint,
  },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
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
