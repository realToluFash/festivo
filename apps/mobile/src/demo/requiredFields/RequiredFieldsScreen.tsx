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
import { EventField } from '../../components/EventField.tsx';
import { Field } from '../../components/Field.tsx';
import { REQUIRED_WORD, type RequiredForm, type RequiredState } from './requiredFieldsRules.ts';

/** sc-190500: the page New event and Add guest open from, so each form opens as it does in the app, a sheet on an iPad. */
export function RequiredFieldsScreen({
  form,
  state,
}: {
  form: RequiredForm | null;
  state: RequiredState;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<RequiredForm | null>(form);
  const [opened, setOpened] = useState(0);
  const newEvent = useRef<ViewInstance>(null);
  const addGuest = useRef<ViewInstance>(null);
  const shown = opened === 0 ? state : 'start';
  const openForm = (which: RequiredForm) => {
    setOpened(opened + 1);
    setOpen(which);
  };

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
            A field the form’s rules need now says Required where Optional used to sit: after the
            label on New event, in the pill on Add guest. Optional fields carry nothing.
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
            onPress={() => openForm('newEvent')}
            testID="required.open.newEvent"
          />
          <Pill
            ref={addGuest}
            label="Add guest"
            kind="secondary"
            onPress={() => openForm('addGuest')}
            testID="required.open.addGuest"
          />
          <DemoOnly title="Demo only">
            <Text size={14} weight="medium" style={styles.lines}>
              Date and time boxes take the sample 13 Mar 2027, 14:00 to 23:00 in place of the
              picker. Cover photo and Group are drawn and not wired. Nothing is sent: Create event
              and Add guest stay on the form. Add guest answers as the server would, and refuses a
              Mobile number of the right length that does not start 07.
            </Text>
          </DemoOnly>
        </View>
      </ScrollView>
      <NewEventRequired
        key={`newEvent-${opened}`}
        open={open === 'newEvent'}
        start={shown}
        opener={newEvent}
        onClose={() => setOpen(null)}
      />
      <AddGuestRequired
        key={`addGuest-${opened}`}
        open={open === 'addGuest'}
        start={shown}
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
