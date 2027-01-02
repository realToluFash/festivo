import { type Href, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '../../components/SettingsParts.tsx';
import { Text } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import { AddGuestRequired } from './AddGuestRequired.tsx';
import { NewEventRequired } from './NewEventRequired.tsx';
import { ADD_GUEST_LINK, NEW_EVENT_LINK } from './RequiredFieldsBoards.ts';
import { EventField } from '../../components/EventField.tsx';
import { Field } from '../../components/Field.tsx';
import { REQUIRED_WORD, type RequiredForm, type RequiredState } from './requiredFieldsRules.ts';

/** sc-190500: the page the uplift's New event and Add guest open from. A link with a form in it opens sc-190501's older one over it. */
export function RequiredFieldsScreen({
  form,
  state,
}: {
  form: RequiredForm | null;
  state: RequiredState;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<RequiredForm | null>(form);
  const router = useRouter();
  const newEvent = useRef<ViewInstance>(null);
  const addGuest = useRef<ViewInstance>(null);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top, paddingBottom: insets.bottom + 40 },
        ]}
      >
        <NavBar />
        <View style={styles.content}>
          <Text size={28} weight="bold" accessibilityRole="header">
            Required fields
          </Text>
          <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
            A field the form’s rules need says Required beside its label. Optional fields carry
            nothing. Pressing the form’s button with any of them empty says how many are missing,
            and which, at the top.
          </Text>
          <View style={styles.sample}>
            <EventField label="Event name" optional={REQUIRED_WORD}>
              {null}
            </EventField>
            <Field label="Full name" pill={REQUIRED_WORD}>
              {null}
            </Field>
            <Field label="Greet as">{null}</Field>
          </View>
          <Pill
            ref={newEvent}
            label="New event"
            kind="secondary"
            onPress={() => router.push(NEW_EVENT_LINK as Href)}
            testID="required.open.newEvent"
          />
          <Pill
            ref={addGuest}
            label="Add guest"
            kind="secondary"
            onPress={() => router.push(ADD_GUEST_LINK as Href)}
            testID="required.open.addGuest"
          />
          <DemoOnly title="Demo only">
            <Text size={14} weight="medium" style={styles.lines}>
              Nothing is sent. New event opens the Overview of the event it made, and Add guest puts
              the guest on its list.
            </Text>
          </DemoOnly>
        </View>
      </ScrollView>
      <NewEventRequired
        open={open === 'newEvent'}
        start={state}
        opener={newEvent}
        onClose={() => setOpen(null)}
      />
      <AddGuestRequired
        open={open === 'addGuest'}
        start={state}
        opener={addGuest}
        onClose={() => setOpen(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorPage },
  body: { flexGrow: 1 },
  content: {
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
  },
  sample: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
  },
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 15 * 1.45 },
});
