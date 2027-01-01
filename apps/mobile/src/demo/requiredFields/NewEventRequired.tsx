import { eventNameLength } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertLine } from '../../components/AlertLine.tsx';
import { EventField } from '../../components/EventField.tsx';
import { DoneLine, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { focusChecked } from '../../components/Field.tsx';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { BoxField } from '../../components/MomentPick.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { FocusedBodyScroll, FocusedScreen, TextAction } from '../../components/Summary.tsx';
import { saidInFullMs } from '../../kit/readOut.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  CoverPreview,
  CoverUpload,
  CurrencySearch,
  SelectBox,
  TypeChoices,
} from '../events/EventEdits.tsx';
import { ORGANISATION, TYPE_WORDS, ZONES, currencyRows } from '../events/EventsSample.ts';
import { W, say } from '../events/EventsWords.ts';
import { currencyShown } from '../events/readableLabels.ts';
import { type NewTyped, checkOf } from '../events/NewEventModel.ts';
import { zonesAtStart } from '../events/startOffsets.ts';
import { ZoneChoices } from '../zoneRow/ZoneLists.tsx';
import { ZONE_LISTS, heldZoneName } from '../zoneRow/zoneRows.ts';
import {
  type ShownError,
  type ShownErrors,
  afterChange,
  afterLeave,
  firstRefused,
  shownCheck,
} from './formErrorRules.ts';
import {
  type RequiredState,
  eventEmpty,
  eventFieldRequired,
  eventFootLine,
  eventLabelOf,
  eventOrder,
  eventStart,
  hostLabel,
  hostsRequired,
  markOf,
  summaryOf,
} from './requiredFieldsRules.ts';
import {
  BringRefused,
  MissingSummary,
  MomentField,
  Part,
  type Refusal,
  Ringed,
  Shown,
  TypedBox,
  useTypedStaysInSight,
} from './RequiredParts.tsx';

type Sheet = 'type' | 'zone' | 'currency';

type Box = 'type' | 'timeZone' | 'currency' | 'startsAt' | 'endsAt';

type Ring = Box | 'startsAt.time' | 'endsAt.time' | null;

const PICKERS: ReadonlySet<string> = new Set<Box>([
  'type',
  'timeZone',
  'currency',
  'startsAt',
  'endsAt',
]);

/** What Create refuses now, each as a required error or one about the value (sc-190501). */
function checked(typed: NewTyped): ShownErrors {
  const lines = checkOf(typed);
  const empty = eventEmpty(typed);
  const found: Record<string, ShownError> = {};
  const add = (key: string, line: string | null | undefined) => {
    if (line != null) found[key] = { kind: empty.has(key) ? 'required' : 'format', line };
  };
  for (const [field, line] of Object.entries(lines.refusals)) add(field, line);
  lines.hosts.forEach((line, at) => add(`host-${typed.hosts[at]?.key}`, line));

  return found;
}

/** What leaving a field rechecks: what it says of the value, never that it is empty. */
function formatLine(typed: NewTyped, key: string): string | null {
  const error = checked(typed)[key];

  return error?.kind === 'format' ? error.line : null;
}

/** Starts and Ends ring whichever box is missing first: the date, then the time. */
function ringOf(key: Box, typed: NewTyped): Exclude<Ring, null> {
  if (key === 'startsAt' && typed.start.date !== '') return 'startsAt.time';
  if (key === 'endsAt' && typed.end.date !== '') return 'endsAt.time';

  return key;
}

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
  const staysInSight = useTypedStaysInSight();
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const keysUp = useKeysUp();
  /** Create's whole label and the keys leave no room for the field between them, so it follows the form while they are up. */
  const footScrolls = large && keysUp;
  const [typed, setTyped] = useState<NewTyped>(() => eventStart(start));
  const refusedStart = start === 'refused' || start === 'oneFixed';
  const [errors, setErrors] = useState<ShownErrors>(() =>
    refusedStart ? checked(eventStart(start)) : {},
  );
  const [attempt, setAttempt] = useState(refusedStart ? 1 : 0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [ring, setRing] = useState<Ring>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [created, setCreated] = useState(false);
  const [views] = useState(() => ({
    inputs: new Map<string, TextInputInstance>(),
    fields: new Map<string, ViewInstance>(),
  }));
  const summaryView = useRef<ViewInstance>(null);
  const typeBox = useRef<ViewInstance>(null);
  const zoneBox = useRef<ViewInstance>(null);
  const currencyBox = useRef<ViewInstance>(null);
  const startDateBox = useRef<ViewInstance>(null);
  const startTimeBox = useRef<ViewInstance>(null);
  const endDateBox = useRef<ViewInstance>(null);
  const endTimeBox = useRef<ViewInstance>(null);
  const toPicker = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const order = eventOrder(typed);
  const check = shownCheck(order, errors, (key) => eventLabelOf(typed, key));
  const summary = summaryOf(check);
  const foot = eventFootLine(check);
  const shown = errors;
  const lineOf = (key: string) => shown[key]?.line ?? null;
  const input = (key: string) => (view: TextInputInstance | null) => keep(views.inputs, key, view);
  const field = (key: string) => (view: ViewInstance | null) => keep(views.fields, key, view);
  const hostsMarked = hostsRequired(typed.hosts);
  const required = (field: Parameters<typeof eventFieldRequired>[0]) =>
    markOf(eventFieldRequired(field));
  /** A required error clears once its value is there; a removed host row takes its error with it; a picked value is rechecked as a left field is. */
  const change = (part: Partial<NewTyped>, picked?: string) => {
    const next = { ...typed, ...part };
    const empty = eventEmpty(next);
    const keys = new Set(eventOrder(next));
    let left: ShownErrors = Object.fromEntries(
      Object.entries(errors).filter(([key]) => keys.has(key)),
    );
    for (const key of Object.keys(left)) left = afterChange(left, key, !empty.has(key));
    if (picked != null) left = afterLeave(left, picked, formatLine(next, picked));
    setTyped(next);
    setErrors(left);
    setCreated(false);
  };
  const leave = (key: string) => setErrors(afterLeave(errors, key, formatLine(typed, key)));
  const create = () => {
    setRing(null);
    const found = checked(typed);
    setErrors(found);
    const first = firstRefused(order, found);
    if (first == null) {
      Keyboard.dismiss();
      setCreated(true);
      return;
    }
    setAttempt(attempt + 1);
    const told = summaryOf(shownCheck(order, found, (key) => eventLabelOf(typed, key)));
    focusFirst(first, told == null ? '' : `${told.title} ${told.body}`);
  };
  useEffect(() => () => clearTimeout(toPicker.current), []);
  const shownOf = (key: string) => ({ current: views.fields.get(key) ?? null });

  /** A text field takes the caret and the keys; a picker stays closed, the keys go down and it takes the ring, and the screen reader moves to it once the scroll has settled and TalkBack has said the summary in full (sc-43907). */
  function focusFirst(key: string, told: string) {
    if (!PICKERS.has(key)) {
      focusChecked({ current: views.inputs.get(key) ?? null });
      setRefusal({ shown: shownOf(key), keep: summaryView, settled: () => {} });
      return;
    }
    const closing = Keyboard.isVisible();
    Keyboard.dismiss();
    const box = ringOf(key as Box, typed);
    const boxes: Record<Exclude<Ring, null>, RefObject<ViewInstance | null>> = {
      type: typeBox,
      timeZone: zoneBox,
      currency: currencyBox,
      startsAt: startDateBox,
      'startsAt.time': startTimeBox,
      endsAt: endDateBox,
      'endsAt.time': endTimeBox,
    };
    setRing(box);
    setRefusal({
      shown: shownOf(key),
      keep: summaryView,
      settled: () => {
        clearTimeout(toPicker.current);
        toPicker.current = setTimeout(
          () => moveScreenReaderFocus(boxes[box].current),
          saidInFullMs(Platform.OS, told, closing),
        );
      },
    });
  }

  function pick(part: Partial<NewTyped>, key: string) {
    setRing(null);
    change(part, key);
  }

  function openSheet(which: Sheet) {
    setRing(null);
    setSheet(which);
  }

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
                      change({ type }, 'type');
                      closeSheet();
                    }}
                    testID="required.newEvent.typeChoices"
                  />
                ) : sheet === 'zone' ? (
                  <ZoneChoices
                    zones={ZONES}
                    value={typed.timeZone}
                    list={zonesAtStart(ZONE_LISTS.en, typed.start)}
                    onPick={(timeZone) => {
                      change({ timeZone }, 'timeZone');
                      closeSheet();
                    }}
                    testID="required.newEvent.zoneChoices"
                  />
                ) : (
                  <CurrencySearch
                    code={typed.currency}
                    rows={currencyRows('')}
                    onPick={(currency) => {
                      change({ currency }, 'currency');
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

  const createFoot = (
    <View
      style={
        footScrolls
          ? styles.footInBody
          : [styles.foot, { paddingBottom: insets.bottom > 0 ? 12 : 34 }]
      }
    >
      {foot != null && (
        <ReadOut words={foot} answer={attempt}>
          <AlertLine text={foot} />
        </ReadOut>
      )}
      {created && <DoneLine text="Created. The demo stays on the form." size={14.5} />}
      <Pill label={W.create} grows onPress={create} testID="required.newEvent.create" />
    </View>
  );

  return (
    <FocusedScreen
      open={open}
      title={W.newEvent}
      verb={null}
      onCancel={onClose}
      cancelTestID="required.newEvent.cancel"
      opener={opener}
      over={over}
      fills
      testID="required.newEvent"
    >
      <FocusedBodyScroll
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={staysInSight}
      >
        <BringRefused refusal={refusal} />
        {summary != null && (
          <MissingSummary summary={summary} attempt={attempt} shown={summaryView} />
        )}
        <Part head={W.aboutHeading}>
          <Shown shown={field('name')}>
            <EventField
              label={W.eventName}
              optional={required('name')}
              error={lineOf('name')}
              errorAttempt={attempt}
              help={say.nameCount(eventNameLength(typed.name))}
            >
              <TypedBox>
                <BoxField
                  ref={input('name')}
                  value={typed.name}
                  wrong={shown.name != null}
                  onChangeText={(name) => change({ name })}
                  onFocus={() => setRing(null)}
                  onBlur={() => leave('name')}
                  autoCorrect={false}
                  accessibilityLabel={W.eventName}
                  testID="required.newEvent.name"
                />
              </TypedBox>
            </EventField>
          </Shown>
          <Shown shown={field('type')}>
            <EventField
              label={W.type}
              optional={required('type')}
              error={lineOf('type')}
              errorAttempt={attempt}
            >
              <Ringed on={ring === 'type'}>
                <SelectBox
                  ref={typeBox}
                  label={W.type}
                  value={typed.type === '' ? null : TYPE_WORDS[typed.type]}
                  placeholder={W.typePlaceholder}
                  wrong={shown.type != null}
                  onPress={() => openSheet('type')}
                  testID="required.newEvent.type"
                />
              </Ringed>
            </EventField>
          </Shown>
        </Part>

        <Part head={W.hostedBy}>
          {typed.hosts.map((host, at) => {
            const label = hostLabel(at);
            const key = `host-${host.key}`;
            const error = lineOf(key);

            return (
              <Shown key={host.key} shown={field(key)}>
                <EventField
                  label={label}
                  optional={markOf(hostsMarked)}
                  error={error}
                  errorAttempt={attempt}
                >
                  <View style={styles.row}>
                    <View style={styles.grow}>
                      <TypedBox>
                        <BoxField
                          ref={input(key)}
                          onFocus={() => setRing(null)}
                          onBlur={() => leave(key)}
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
                      </TypedBox>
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
              </Shown>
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
            error={lineOf('startsAt')}
            onDate={() => pick({ start: { ...typed.start, date: SAMPLE_DAY } }, 'startsAt')}
            onTime={() => pick({ start: { ...typed.start, time: '14:00' } }, 'startsAt')}
            ring={ring === 'startsAt' ? 'date' : ring === 'startsAt.time' ? 'time' : null}
            shown={field('startsAt')}
            dateBox={startDateBox}
            timeBox={startTimeBox}
            testID="required.newEvent.starts"
          />
          <MomentField
            label={W.ends}
            required={eventFieldRequired('endsAt')}
            date={DAY_WORDS[typed.end.date] ?? null}
            time={typed.end.time === '' ? null : typed.end.time}
            error={lineOf('endsAt')}
            onDate={() => pick({ end: { ...typed.end, date: SAMPLE_DAY } }, 'endsAt')}
            onTime={() => pick({ end: { ...typed.end, time: '23:00' } }, 'endsAt')}
            ring={ring === 'endsAt' ? 'date' : ring === 'endsAt.time' ? 'time' : null}
            shown={field('endsAt')}
            dateBox={endDateBox}
            timeBox={endTimeBox}
            testID="required.newEvent.ends"
          />
        </Part>

        <Part head={W.venue}>
          <Shown shown={field('venueName')}>
            <EventField
              label={W.venueName}
              optional={required('venueName')}
              error={lineOf('venueName')}
              errorAttempt={attempt}
            >
              <TypedBox>
                <BoxField
                  ref={input('venueName')}
                  onFocus={() => setRing(null)}
                  onBlur={() => leave('venueName')}
                  value={typed.venueName}
                  wrong={shown.venueName != null}
                  onChangeText={(venueName) => change({ venueName })}
                  autoCorrect={false}
                  accessibilityLabel={W.venueName}
                  testID="required.newEvent.venueName"
                />
              </TypedBox>
            </EventField>
          </Shown>
          <Shown shown={field('venueAddress')}>
            <EventField
              label="Address"
              optional={required('venueAddress')}
              error={lineOf('venueAddress')}
              errorAttempt={attempt}
            >
              <TypedBox>
                <BoxField
                  ref={input('venueAddress')}
                  onFocus={() => setRing(null)}
                  onBlur={() => leave('venueAddress')}
                  value={typed.venueAddress}
                  wrong={shown.venueAddress != null}
                  onChangeText={(venueAddress) => change({ venueAddress })}
                  autoCorrect={false}
                  accessibilityLabel="Address"
                  testID="required.newEvent.venueAddress"
                />
              </TypedBox>
            </EventField>
          </Shown>
          <Shown shown={field('arrivalNote')}>
            <EventField
              label="Arrival note"
              optional={required('arrivalNote')}
              error={lineOf('arrivalNote')}
              errorAttempt={attempt}
              help="Guests read this before they arrive."
            >
              <TypedBox>
                <BoxField
                  ref={input('arrivalNote')}
                  onFocus={() => setRing(null)}
                  onBlur={() => leave('arrivalNote')}
                  value={typed.note}
                  wrong={shown.arrivalNote != null}
                  onChangeText={(note) => change({ note })}
                  multiline
                  accessibilityLabel="Arrival note"
                  testID="required.newEvent.note"
                />
              </TypedBox>
            </EventField>
          </Shown>
        </Part>

        <Part head={W.zoneHeading}>
          <Shown shown={field('timeZone')}>
            <EventField
              label={W.timeZone}
              optional={required('timeZone')}
              error={lineOf('timeZone')}
              errorAttempt={attempt}
              help={say.timesIn(typed.timeZone)}
            >
              <Ringed on={ring === 'timeZone'}>
                <SelectBox
                  ref={zoneBox}
                  label={W.timeZone}
                  value={heldZoneName(typed.timeZone, zonesAtStart(ZONE_LISTS.en, typed.start))}
                  wrong={shown.timeZone != null}
                  onPress={() => openSheet('zone')}
                  testID="required.newEvent.timeZone"
                />
              </Ringed>
            </EventField>
          </Shown>
          <Shown shown={field('currency')}>
            <EventField
              label={W.currency}
              optional={required('currency')}
              error={lineOf('currency')}
              errorAttempt={attempt}
              help={say.defaultsHint(ORGANISATION)}
            >
              <Ringed on={ring === 'currency'}>
                <SelectBox
                  ref={currencyBox}
                  label={W.currency}
                  value={currencyShown(typed.currency)}
                  placeholder={W.currencyBlank}
                  wrong={shown.currency != null}
                  onPress={() => openSheet('currency')}
                  testID="required.newEvent.currency"
                />
              </Ringed>
            </EventField>
          </Shown>
        </Part>
        {footScrolls && createFoot}
      </FocusedBodyScroll>
      {!footScrolls && createFoot}
    </FocusedScreen>
  );
}

/** Keeps a field's view by its key while it is drawn, for the refusal that focuses it. */
function keep<T>(views: Map<string, T>, key: string, view: T | null): void {
  if (view == null) views.delete(key);
  else views.set(key, view);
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
  footInBody: { gap: 8 },
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
