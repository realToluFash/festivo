import { type RefObject, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SelectBox } from '../../components/EventEdits.tsx';
import { TextField } from '../../components/Field.tsx';
import { DoneLine } from '../../components/FormLayers.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { FocusedBodyScroll, FocusedScreen, TextAction } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  CURRENCIES,
  EVENT_TYPES,
  type EventDraft,
  type RequiredState,
  SAMPLE_DATE,
  SAMPLE_END,
  SAMPLE_START,
  ZONES,
  eventMarks,
  eventStart,
  isRequired,
  missingOf,
  spokenLabel,
  summaryOf,
} from './requiredFieldsRules.ts';
import { MarkedField, MissingSummary, MomentField, Part, choiceSheet } from './RequiredParts.tsx';

type Sheet = 'type' | 'zone' | 'currency';

const NAME_MOST = 100;

/** New event as sc-190500 marks it: Required on the fields Create needs, and what is missing at the top once Create is pressed. */
export function NewEventRequired({
  open,
  start,
  opener,
  onClose,
}: {
  open: boolean;
  start: RequiredState;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<EventDraft>(() => eventStart(start));
  const [tried, setTried] = useState(start !== 'start');
  const [attempt, setAttempt] = useState(start === 'start' ? 0 : 1);
  const [toTop, setToTop] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [created, setCreated] = useState(false);
  const marks = eventMarks(draft);
  const missing = missingOf(marks);
  const summary = tried ? summaryOf(missing) : null;
  const required = (key: string) => isRequired(marks, key);
  const empty = (key: string) => tried && marks.find((mark) => mark.key === key)?.filled === false;
  const change = (part: Partial<EventDraft>) => {
    setDraft({ ...draft, ...part });
    setCreated(false);
  };
  const create = () => {
    Keyboard.dismiss();
    setTried(true);
    if (missing.length > 0) {
      setAttempt(attempt + 1);
      setToTop(toTop + 1);
      return;
    }
    setCreated(true);
  };
  const over =
    sheet === 'type'
      ? choiceSheet('Type', EVENT_TYPES, draft.type, pickTo('type'), () => setSheet(null))
      : sheet === 'zone'
        ? choiceSheet('Time zone', ZONES, draft.timeZone, pickTo('timeZone'), () => setSheet(null))
        : sheet === 'currency'
          ? choiceSheet('Currency', CURRENCIES, draft.currency, pickTo('currency'), () =>
              setSheet(null),
            )
          : null;

  function pickTo(key: 'type' | 'timeZone' | 'currency') {
    return (choice: string) => {
      change({ [key]: choice });
      setSheet(null);
    };
  }

  return (
    <FocusedScreen
      open={open}
      title="New event"
      verb={null}
      onCancel={onClose}
      cancelTestID="required.newEvent.cancel"
      opener={opener}
      over={over}
      toTop={toTop}
      fills
      testID="required.newEvent"
    >
      <FocusedBodyScroll
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {summary != null && <MissingSummary summary={summary} attempt={attempt} />}
        <Part head="About the event">
          <MarkedField
            label="Event name"
            required
            error={empty('name') ? 'Give the event a name.' : null}
            help={`${[...draft.name].length} of ${NAME_MOST} characters`}
          >
            <TextField
              value={draft.name}
              onChangeText={(name) => change({ name })}
              wrong={empty('name')}
              autoCorrect={false}
              accessibilityLabel={spokenLabel('Event name', true)}
              testID="required.newEvent.name"
            />
          </MarkedField>
          <MarkedField
            label="Type"
            required
            error={empty('type') ? 'Choose what kind of event it is.' : null}
          >
            <SelectBox
              label={spokenLabel('Type', true)}
              value={draft.type}
              placeholder="Choose what kind of event"
              wrong={empty('type')}
              onPress={() => setSheet('type')}
              testID="required.newEvent.type"
            />
          </MarkedField>
        </Part>

        <Part head="Hosted by">
          {draft.hosts.map((host, at) => {
            const key = `host-${at}`;
            const label = `Host ${at + 1}`;

            return (
              <MarkedField
                key={key}
                label={label}
                required={required(key)}
                error={empty(key) && required(key) ? 'Enter a name or remove this host.' : null}
              >
                <View style={styles.row}>
                  <View style={styles.grow}>
                    <TextField
                      value={host}
                      onChangeText={(name) =>
                        change({ hosts: draft.hosts.map((one, i) => (i === at ? name : one)) })
                      }
                      wrong={empty(key) && required(key)}
                      autoCapitalize="words"
                      autoCorrect={false}
                      accessibilityLabel={spokenLabel(label, required(key))}
                      testID={`required.newEvent.host.${at}`}
                    />
                  </View>
                  {draft.hosts.length > 1 && (
                    <TextAction
                      label="Remove"
                      onPress={() => change({ hosts: draft.hosts.filter((_, i) => i !== at) })}
                      accessibilityLabel={`Remove ${label}`}
                      testID={`required.newEvent.host.${at}.remove`}
                    />
                  )}
                </View>
              </MarkedField>
            );
          })}
          {draft.hosts.length < 6 && (
            <TextAction
              label="Add a host"
              glyph="plus"
              onPress={() => change({ hosts: [...draft.hosts, ''] })}
              testID="required.newEvent.addHost"
            />
          )}
        </Part>

        <Part head="When">
          <MomentField
            label="Starts"
            required
            date={draft.startDate}
            time={draft.startTime}
            onDate={() => change({ startDate: SAMPLE_DATE })}
            onTime={() => change({ startTime: SAMPLE_START })}
            testID="required.newEvent.starts"
          />
          <MomentField
            label="Ends"
            required
            date={draft.endDate}
            time={draft.endTime}
            onDate={() => change({ endDate: SAMPLE_DATE })}
            onTime={() => change({ endTime: SAMPLE_END })}
            testID="required.newEvent.ends"
          />
        </Part>

        <Part head="Venue">
          <MarkedField label="Venue name" required={false}>
            <TextField
              value={draft.venueName}
              onChangeText={(venueName) => change({ venueName })}
              autoCorrect={false}
              accessibilityLabel="Venue name"
              testID="required.newEvent.venueName"
            />
          </MarkedField>
          <MarkedField label="Address" required={false}>
            <TextField
              value={draft.venueAddress}
              onChangeText={(venueAddress) => change({ venueAddress })}
              autoCorrect={false}
              accessibilityLabel="Address"
              testID="required.newEvent.venueAddress"
            />
          </MarkedField>
          <MarkedField
            label="Arrival note"
            required={false}
            help="Guests read this before they arrive."
          >
            <TextField
              value={draft.note}
              onChangeText={(note) => change({ note })}
              multiline
              accessibilityLabel="Arrival note"
              testID="required.newEvent.note"
            />
          </MarkedField>
        </Part>

        <Part head="Time zone and currency">
          <MarkedField
            label="Time zone"
            required
            help={draft.timeZone == null ? undefined : `Times are in ${draft.timeZone}.`}
          >
            <SelectBox
              label={spokenLabel('Time zone', true)}
              value={draft.timeZone}
              onPress={() => setSheet('zone')}
              testID="required.newEvent.timeZone"
            />
          </MarkedField>
          <MarkedField
            label="Currency"
            required
            help="QA Organisation’s default. Change it for this event."
          >
            <SelectBox
              label={spokenLabel('Currency', true)}
              value={draft.currency}
              onPress={() => setSheet('currency')}
              testID="required.newEvent.currency"
            />
          </MarkedField>
        </Part>
      </FocusedBodyScroll>
      <View style={[styles.foot, { paddingBottom: insets.bottom > 0 ? 12 : 34 }]}>
        {created && <DoneLine text="Created. The demo stays on the form." size={14.5} />}
        <Pill label="Create event" onPress={create} testID="required.newEvent.create" />
      </View>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  body: {
    gap: tokens.space3xl,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
