import { eventNameLength } from '@soirely/domain';
import { type RefObject, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertLine } from '../../components/AlertLine.tsx';
import { EventField } from '../../components/EventField.tsx';
import { DoneLine, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { FocusedBodyScroll, FocusedScreen, TextAction } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  CoverPreview,
  CoverUpload,
  CurrencySearch,
  SelectBox,
  TypeChoices,
} from '../events/EventEdits.tsx';
import {
  ORGANISATION,
  TYPE_WORDS,
  ZONES,
  currencyRows,
  currencyWords,
} from '../events/EventsSample.ts';
import { W, say } from '../events/EventsWords.ts';
import { type NewTyped, checkOf } from '../events/NewEventModel.ts';
import { ZoneChoices } from '../zoneRow/ZoneLists.tsx';
import { ZONE_LISTS, heldZoneName } from '../zoneRow/zoneRows.ts';
import {
  type RequiredState,
  eventCheck,
  eventFieldRequired,
  eventFootLine,
  eventStart,
  hostLabel,
  hostsRequired,
  markOf,
  summaryOf,
} from './requiredFieldsRules.ts';
import { MissingSummary, MomentField, Part } from './RequiredParts.tsx';

type Sheet = 'type' | 'zone' | 'currency';

const SAMPLE_DAY = '2027-03-13';
const DAY_WORDS: Record<string, string> = { [SAMPLE_DAY]: 'Sat 13 Mar 2027' };
const HOSTS_MOST = 6;

/** New event as sc-190500 marks it: the product's EventField carries Required where Optional sat, the rules are the domain's, and what is missing shows at the top once Create is pressed. */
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
  const [typed, setTyped] = useState<NewTyped>(() => eventStart(start));
  const [tried, setTried] = useState(start === 'refused');
  const [attempt, setAttempt] = useState(start === 'refused' ? 1 : 0);
  const [toTop, setToTop] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [created, setCreated] = useState(false);
  const now = eventCheck(typed);
  const lines = checkOf(typed);
  const summary = tried ? summaryOf(now) : null;
  const foot = tried ? eventFootLine(now) : null;
  const shown = tried ? lines.refusals : {};
  const hostsMarked = hostsRequired(typed.hosts);
  const required = (field: Parameters<typeof eventFieldRequired>[0]) =>
    markOf(eventFieldRequired(field));
  const change = (part: Partial<NewTyped>) => {
    setTyped((was) => ({ ...was, ...part }));
    setCreated(false);
  };
  const create = () => {
    Keyboard.dismiss();
    setTried(true);
    if (now.missing.length + now.others.length > 0) {
      setAttempt(attempt + 1);
      setToTop(toTop + 1);
      return;
    }
    setCreated(true);
  };
  const closeSheet = () => setSheet(null);
  const over =
    sheet == null
      ? null
      : {
          layer: (
            <SheetLayer onClose={closeSheet} label={W.cancel}>
              <SheetBody
                title={sheet === 'type' ? W.type : sheet === 'zone' ? W.timeZone : W.currency}
                close={W.cancel}
                onClose={closeSheet}
              >
                {sheet === 'type' ? (
                  <TypeChoices
                    type={typed.type === '' ? null : typed.type}
                    onPick={(type) => {
                      change({ type });
                      closeSheet();
                    }}
                    testID="required.newEvent.typeChoices"
                  />
                ) : sheet === 'zone' ? (
                  <ZoneChoices
                    zones={ZONES}
                    value={typed.timeZone}
                    onPick={(timeZone) => {
                      change({ timeZone });
                      closeSheet();
                    }}
                    testID="required.newEvent.zoneChoices"
                  />
                ) : (
                  <CurrencySearch
                    code={typed.currency}
                    rows={currencyRows('')}
                    onPick={(currency) => {
                      change({ currency });
                      closeSheet();
                    }}
                    testID="required.newEvent.currencyChoices"
                  />
                )}
              </SheetBody>
            </SheetLayer>
          ),
          onClose: closeSheet,
        };

  return (
    <FocusedScreen
      open={open}
      title={W.newEvent}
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
        <Part head={W.aboutHeading}>
          <EventField
            label={W.eventName}
            optional={required('name')}
            error={shown.name ?? null}
            errorAttempt={attempt}
            help={say.nameCount(eventNameLength(typed.name))}
          >
            <BoxField
              value={typed.name}
              wrong={shown.name != null}
              onChangeText={(name) => change({ name })}
              autoCorrect={false}
              accessibilityLabel={W.eventName}
              testID="required.newEvent.name"
            />
          </EventField>
          <EventField
            label={W.type}
            optional={required('type')}
            error={shown.type ?? null}
            errorAttempt={attempt}
          >
            <SelectBox
              label={W.type}
              value={typed.type === '' ? null : TYPE_WORDS[typed.type]}
              placeholder={W.typePlaceholder}
              wrong={shown.type != null}
              onPress={() => setSheet('type')}
              testID="required.newEvent.type"
            />
          </EventField>
        </Part>

        <Part head={W.hostedBy}>
          {typed.hosts.map((host, at) => {
            const label = hostLabel(at);
            const error = tried ? (lines.hosts[at] ?? null) : null;

            return (
              <EventField
                key={host.key}
                label={label}
                optional={markOf(hostsMarked)}
                error={error}
                errorAttempt={attempt}
              >
                <View style={styles.row}>
                  <View style={styles.grow}>
                    <BoxField
                      value={host.name}
                      wrong={error != null}
                      onChangeText={(name) =>
                        change({
                          hosts: typed.hosts.map((one) =>
                            one.key === host.key ? { ...one, name } : one,
                          ),
                        })
                      }
                      autoCapitalize="words"
                      autoCorrect={false}
                      accessibilityLabel={label}
                      testID={`required.newEvent.host.${at}`}
                    />
                  </View>
                  {typed.hosts.length > 1 && (
                    <TextAction
                      label="Remove"
                      onPress={() =>
                        change({ hosts: typed.hosts.filter((one) => one.key !== host.key) })
                      }
                      accessibilityLabel={`Remove ${label}`}
                      testID={`required.newEvent.host.${at}.remove`}
                    />
                  )}
                </View>
              </EventField>
            );
          })}
          {typed.hosts.length < HOSTS_MOST && (
            <TextAction
              label="Add a host"
              glyph="plus"
              onPress={() =>
                change({
                  hosts: [
                    ...typed.hosts,
                    { key: Math.max(...typed.hosts.map((one) => one.key)) + 1, name: '' },
                  ],
                })
              }
              testID="required.newEvent.addHost"
            />
          )}
        </Part>

        <Part head={W.coverPhoto}>
          <CoverPreview
            photo={false}
            meshKey={typed.type === '' ? 'new-event' : typed.type}
            id="required-new-event-cover"
          />
          <CoverUpload kind="secondary" off onUpload={() => {}} testID="required.newEvent.cover" />
        </Part>

        <Part head={W.whenHeading}>
          <MomentField
            label={W.starts}
            required={eventFieldRequired('startsAt')}
            date={DAY_WORDS[typed.start.date] ?? null}
            time={typed.start.time === '' ? null : typed.start.time}
            error={shown.startsAt ?? null}
            onDate={() => change({ start: { ...typed.start, date: SAMPLE_DAY } })}
            onTime={() => change({ start: { ...typed.start, time: '14:00' } })}
            testID="required.newEvent.starts"
          />
          <MomentField
            label={W.ends}
            required={eventFieldRequired('endsAt')}
            date={DAY_WORDS[typed.end.date] ?? null}
            time={typed.end.time === '' ? null : typed.end.time}
            error={shown.endsAt ?? null}
            onDate={() => change({ end: { ...typed.end, date: SAMPLE_DAY } })}
            onTime={() => change({ end: { ...typed.end, time: '23:00' } })}
            testID="required.newEvent.ends"
          />
        </Part>

        <Part head={W.venue}>
          <EventField
            label={W.venueName}
            optional={required('venueName')}
            error={shown.venueName ?? null}
            errorAttempt={attempt}
          >
            <BoxField
              value={typed.venueName}
              wrong={shown.venueName != null}
              onChangeText={(venueName) => change({ venueName })}
              autoCorrect={false}
              accessibilityLabel={W.venueName}
              testID="required.newEvent.venueName"
            />
          </EventField>
          <EventField
            label="Address"
            optional={required('venueAddress')}
            error={shown.venueAddress ?? null}
            errorAttempt={attempt}
          >
            <BoxField
              value={typed.venueAddress}
              wrong={shown.venueAddress != null}
              onChangeText={(venueAddress) => change({ venueAddress })}
              autoCorrect={false}
              accessibilityLabel="Address"
              testID="required.newEvent.venueAddress"
            />
          </EventField>
          <EventField
            label="Arrival note"
            optional={required('arrivalNote')}
            error={shown.arrivalNote ?? null}
            errorAttempt={attempt}
            help="Guests read this before they arrive."
          >
            <BoxField
              value={typed.note}
              wrong={shown.arrivalNote != null}
              onChangeText={(note) => change({ note })}
              multiline
              accessibilityLabel="Arrival note"
              testID="required.newEvent.note"
            />
          </EventField>
        </Part>

        <Part head={W.zoneHeading}>
          <EventField
            label={W.timeZone}
            optional={required('timeZone')}
            error={shown.timeZone ?? null}
            errorAttempt={attempt}
            help={say.timesIn(typed.timeZone)}
          >
            <SelectBox
              label={W.timeZone}
              value={heldZoneName(typed.timeZone, ZONE_LISTS.en)}
              wrong={shown.timeZone != null}
              onPress={() => setSheet('zone')}
              testID="required.newEvent.timeZone"
            />
          </EventField>
          <EventField
            label={W.currency}
            optional={required('currency')}
            error={shown.currency ?? null}
            errorAttempt={attempt}
            help={say.defaultsHint(ORGANISATION)}
          >
            <SelectBox
              label={W.currency}
              value={typed.currency === '' ? null : currencyWords(typed.currency)}
              placeholder={W.currencyBlank}
              wrong={shown.currency != null}
              onPress={() => setSheet('currency')}
              testID="required.newEvent.currency"
            />
          </EventField>
        </Part>
      </FocusedBodyScroll>
      <View style={[styles.foot, { paddingBottom: insets.bottom > 0 ? 12 : 34 }]}>
        {foot != null && (
          <ReadOut words={foot} answer={attempt}>
            <AlertLine text={foot} />
          </ReadOut>
        )}
        {created && <DoneLine text="Created. The demo stays on the form." size={14.5} />}
        <Pill label={W.create} onPress={create} testID="required.newEvent.create" />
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
