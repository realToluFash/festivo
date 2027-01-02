import { COVER_DESCRIPTION_MAXIMUM } from '@soirely/domain';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventField, NoteBox } from '../../components/EventEdits.tsx';
import { fieldReshaped, focusedField } from '../../components/focusedField.ts';
import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { LIFT } from '../../components/keyboardWatch.ts';
import { BoxField } from '../../components/MomentPick.tsx';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { Text } from '../../components/Text.tsx';
import { NOTE_SHORTEST } from '../../kit/noteBox.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import { BoxInSight, GrowingBox } from './GrowingBox.tsx';
import {
  type FieldValues,
  type GrowingFieldKey,
  type GrowingState,
  SAMPLE,
  START_HEIGHT,
  focusedIn,
  heightWord,
  oneLineWord,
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
  const [fills, setFills] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const { resized } = useFocusedFieldInSight(scroll, offset, origin);
  const opening = fills === 0;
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
  // iOS keeps a growing field's height when its words change without typing, so each fill draws the fields afresh.
  const fill = (words: Partial<FieldValues>) => () => {
    setValues((was) => ({ ...was, ...words }));
    setFills((was) => was + 1);
  };
  useLayoutEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);
  const count = [...values.describe].length;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={LIFT.avoid ?? undefined}>
      <ScrollView
        ref={scroll}
        style={styles.screen}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={LIFT.adjustScrollInsets}
        scrollEventThrottle={16}
        onLayout={resized}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
        }}
        onContentSizeChange={() => fieldReshaped(focusedField())}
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
            <BoxInSight key={`host-${fills}`}>
              <GrowingBox
                onLayout={measured('host')}
                value={values.host}
                onChangeText={set('host')}
                submitBehavior="blurAndSubmit"
                autoCapitalize="words"
                autoCorrect={false}
                autoFocus={opening && focus === 'host'}
                accessibilityLabel={t('eventHosts.label', { position: 1 })}
                testID="demo.growingField.host"
              />
            </BoxInSight>
          </View>

          <View style={styles.group}>
            <View style={styles.photo} accessible accessibilityLabel="Cover photo chosen">
              <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
                Cover photo chosen
              </Text>
            </View>
            <EventField
              label={t('eventCover.describe')}
              optional
              help={t('eventCover.describeHint')}
            >
              <BoxInSight key={`describe-${fills}`}>
                <GrowingBox
                  onLayout={measured('describe')}
                  value={values.describe}
                  onChangeText={set('describe')}
                  accessibilityLabel={`${t('eventCover.describe')} · ${t('eventForm.optional')}`}
                  testID="demo.growingField.describe"
                />
              </BoxInSight>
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
            <BoxInSight key={`note-${fills}`}>
              <NoteBox
                onLayout={measured('note')}
                value={values.note}
                onChangeText={set('note')}
                autoFocus={opening && state === 'tall'}
                accessibilityLabel={`${t('eventForm.arrivalNote')} · ${t('eventForm.optional')}`}
                testID="demo.growingField.note"
              />
            </BoxInSight>
          </EventField>

          <DemoOnly title="Fill or clear the fields without typing. Sample words only; nothing is saved or sent.">
            <Step
              label="One line"
              onPress={fill({ host: SAMPLE.host, describe: SAMPLE.describe })}
              testID="demo.growingField.fill.one"
            />
            <Step
              label="Two lines"
              onPress={fill({ host: SAMPLE.hostLong, describe: SAMPLE.describeLong })}
              testID="demo.growingField.fill.two"
            />
            <Step
              label="Clear"
              onPress={fill({ host: '', describe: '', note: '' })}
              testID="demo.growingField.clear"
            />
            <Step
              label="Note, three lines"
              onPress={fill({ note: SAMPLE.noteLong })}
              testID="demo.growingField.fill.note"
            />
            <Text
              size={tokens.typeSmall.size}
              style={styles.secondary}
              testID="demo.growingField.heights"
            >
              {[
                `Event name: ${oneLineWord(heights.name)}`,
                `Host 1 box: ${heightWord(heights.host ?? 0, startOf('host'))}`,
                `Describe the image box: ${heightWord(heights.describe ?? 0, startOf('describe'))}`,
                `Arrival note box: ${heightWord(heights.note ?? 0, startOf('note'))}`,
              ].join('\n')}
            </Text>
          </DemoOnly>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
