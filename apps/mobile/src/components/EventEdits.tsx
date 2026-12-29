import {
  COVER_MIDDLE,
  EVENT_TYPES,
  type EventType,
  GOOGLE_MAPS_CREDIT,
  HOSTS_MAXIMUM,
  type HostFocus,
  type HostRow,
  type HostsChange,
  foldedName,
  hostCalled,
  movedHost,
  removedHost,
} from '@soirely/domain';
import {
  Children,
  type ComponentProps,
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { type EditPart } from '../kit/eventNav.ts';
import { NOTE_LINE, NOTE_SHORTEST, NOTE_TALLEST } from '../kit/noteBox.ts';
import { meshFor } from '../kit/today.ts';
import { weight } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { LineIcon } from './AccountCard.tsx';
import { AlertLine } from './AlertLine.tsx';
import { EventField as ProductField } from './EventField.tsx';
import { EventMesh } from './EventMesh.tsx';
import { currencyMatches } from './currencyMatches.ts';
import { EventNotice } from './EventNotice.tsx';
import { OnOffSwitch } from './OnOffSwitch.tsx';
import { fieldListed, fieldUnlisted, holdPicks, picksHeld } from './focusedField.ts';
import { SearchField } from './EventsSearch.tsx';
import { TextField, type TextFieldProps, focusNewField } from './Field.tsx';
import { Glyph } from './Glyph.tsx';
import { BoxField, MomentBox, type Picking, PickerLayer, rememberOpener } from './MomentPick.tsx';
import { PICKER_CHOICE } from './pickerChoice.ts';
import { RadioMark } from './RadioMark.tsx';
import { ZoneChoices } from './ZoneLists.tsx';
import { useReadOut } from './ReadOut.tsx';
import { hostTarget } from './hostTarget.ts';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { useShellLayout } from './settingsShell.ts';
import { Pill } from './SettingsParts.tsx';
import { GlyphMark } from './StatusMark.tsx';
import {
  ASK_WIDTH,
  type AskProps,
  FocusedScreen,
  Row,
  RowList,
  RowRule,
  TextAction,
} from './Summary.tsx';
import { Text } from './Text.tsx';
import { GOOGLE_MAPS_LOGO } from './googleMapsLogo.ts';
import { useLeaveAsk } from './useLeaveAsk.ts';

export const EDIT_PARTS: readonly EditPart[] = [
  'dates',
  'replyBy',
  'venue',
  'hosts',
  'type',
  'currency',
  'name',
  'cover',
];

const TITLE_KEY: Record<EditPart, string> = {
  dates: 'eventPage.dates',
  replyBy: 'replyBy.label',
  venue: 'eventPage.venue',
  hosts: 'eventHosts.heading',
  type: 'eventForm.type',
  currency: 'eventForm.currency',
  name: 'eventPage.eventName',
  cover: 'eventCover.dialogTitle',
};

export function useEditTitle(): (part: EditPart) => string {
  const { t } = useTranslation();

  return (part) => t(TITLE_KEY[part]);
}

type Opener = RefObject<ScreenReaderTarget | null>;

export interface ShellProps {
  open: boolean;
  title: string;
  testID: string;
  opener: Opener;
  verb?: string;
  changed: boolean;
  /** A save out: Save says so, and Cancel waits until it answers. */
  busy?: boolean;
  onSave: () => void;
  onClose: () => void;
  asking?: 'discard' | 'latest' | null;
  /** Somebody else saved since it opened (412): what was typed stays, and Show the latest asks first. */
  elsewhere?: { onLatest: () => void; pending?: boolean } | null;
  /** A save that failed: today's Not saved, or the role's refusal (403), in the same place. */
  failed?: string | null;
  /** Counts the saves answered with a notice up here: each one takes the screen back to its top (sc-74540). */
  noticed?: number;
  ask?: AskProps | null;
  over?: { layer: ReactNode; onClose: () => void } | null;
  toast?: { words: string; onClose: () => void } | null;
  children: ReactNode;
}

export function useEditGap(): number {
  return useShellLayout() === 'phone' ? tokens.spaceXl : tokens.spaceLg;
}

/** Each part on its own screen: Cancel, the part's title and Save, which stays off until something changes. */
export function EditShell({
  open,
  title,
  testID,
  opener,
  verb,
  changed,
  busy = false,
  onSave,
  onClose,
  asking = null,
  elsewhere = null,
  failed = null,
  noticed = 0,
  ask = null,
  over = null,
  toast = null,
  children,
}: ShellProps) {
  const { t } = useTranslation();
  const [question, setQuestion] = useState<'discard' | 'latest' | null>(asking);
  const gap = useEditGap();
  const leaves = useLeaveAsk(open && changed && !busy, () => setQuestion('discard'), onClose);
  const discard: AskProps | null =
    question === 'discard'
      ? {
          title: t('eventEdit.discardTitle'),
          line: t('eventEdit.discardLine'),
          keep: { label: t('eventEdit.keepEditing'), testID: `${testID}.keep` },
          confirm: { label: t('eventEdit.discard'), testID: `${testID}.discard`, removes: true },
          onKeep: () => {
            setQuestion(null);
            leaves.keep();
          },
          onConfirm: () => {
            setQuestion(null);
            leaves.discard();
          },
        }
      : null;
  const latest: AskProps | null =
    question === 'latest' && elsewhere != null
      ? {
          title: t('eventEdit.showLatestTitle'),
          line: t('eventEdit.showLatestBody'),
          keep: { label: t('eventEdit.keepEditing'), testID: `${testID}.latest.keep` },
          confirm: {
            label: t('eventEdit.showLatest'),
            testID: `${testID}.latest.show`,
            removes: true,
            busy: elsewhere.pending === true ? t('eventEdit.showLatest') : undefined,
            busyWords: t('eventEdit.showLatest'),
          },
          onKeep: () => setQuestion(null),
          onConfirm: () => {
            setQuestion(null);
            elsewhere.onLatest();
          },
        }
      : null;
  const asked = latest ?? ask ?? discard;

  return (
    <FocusedScreen
      gap={gap}
      open={open}
      title={title}
      verb={{
        label: verb ?? t('eventEdit.savePart'),
        busyLabel: t('eventEdit.saving'),
        on: changed && !busy,
        onPress: onSave,
        busy,
        testID: `${testID}.save`,
      }}
      waits={busy}
      onCancel={() => leaves.leave()}
      cancelTestID={`${testID}.cancel`}
      opener={opener}
      ask={asked && { ...asked, width: ASK_WIDTH }}
      over={over}
      toast={toast}
      toTop={noticed}
      testID={testID}
    >
      {elsewhere != null && (
        <EventNotice
          tone="broken"
          words={t('eventEdit.changedElsewhere')}
          interrupts
          actions={
            <TextAction
              label={t('eventEdit.showLatest')}
              onPress={() => setQuestion('latest')}
              testID={`${testID}.latest`}
            />
          }
        />
      )}
      {failed != null && <EventNotice tone="broken" words={failed} interrupts />}
      {children}
    </FocusedScreen>
  );
}

export function EventField({
  optional = false,
  ...rest
}: Omit<ComponentProps<typeof ProductField>, 'optional'> & { optional?: boolean }) {
  const { t } = useTranslation();

  return <ProductField {...rest} optional={optional ? t('eventForm.optional') : undefined} />;
}

export function Choices<Key extends string>({
  items,
  on,
  onPick,
  testID,
  closesPicker = false,
}: {
  items: readonly { key: Key; title: string }[];
  on: Key | null;
  onPick: (key: Key) => void;
  testID: string;
  closesPicker?: boolean;
}) {
  return (
    <View accessibilityRole="radiogroup">
      <RowList
        items={items.map((one) => ({
          key: one.key,
          row: (
            <Row
              title={one.title}
              trail={<RadioMark on={one.key === on} />}
              accent={one.key === on}
              onPress={() => onPick(one.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: one.key === on }}
              nativeID={closesPicker ? PICKER_CHOICE : undefined}
              testID={`${testID}.${one.key}`}
            />
          ),
        }))}
      />
    </View>
  );
}

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.labelled}>
      <Text size={14} weight="semibold" style={styles.label}>
        {label}
      </Text>
      {children}
    </View>
  );
}

export function DatePair({
  label,
  at,
  locale,
  wrong = false,
  line = null,
  firstRef,
  onPick,
  testID,
  proposal,
  linesQuiet = false,
  children,
}: {
  label: string;
  at: { date: string; time: string };
  locale: string;
  wrong?: boolean;
  line?: string | null;
  firstRef?: RefObject<ViewInstance | null>;
  onPick: (mode: 'date' | 'time') => void;
  testID: string;
  proposal?: ReactNode;
  linesQuiet?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const dateRef = useRef<ViewInstance | null>(null);
  const timeRef = useRef<ViewInstance | null>(null);
  const slot = (mode: 'date' | 'time') => {
    const value = mode === 'date' ? at.date : at.time;
    const word = mode === 'date' ? t('eventForm.date') : t('eventForm.time');
    const width = mode === 'time' ? 104 : undefined;
    const id = `${testID}${mode === 'date' ? 'Date' : 'Time'}`;
    const own = mode === 'date' ? dateRef : timeRef;
    const ref = (view: ViewInstance | null) => {
      own.current = view;
      if (mode === 'date' && firstRef != null) firstRef.current = view;
    };
    const open = () => {
      rememberOpener(own);
      onPick(mode);
    };

    return value === '' ? (
      <Pressable
        ref={ref}
        onPress={open}
        style={({ pressed }) => [
          styles.select,
          width == null ? styles.grow : { width },
          wrong && styles.selectWrong,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${word}`}
        {...(wrong && line != null ? { accessibilityHint: line } : {})}
        testID={id}
      >
        <Text size={16} weight="medium" accessible={false} style={styles.secondary}>
          {word}
        </Text>
      </Pressable>
    ) : (
      <MomentBox
        ref={ref}
        label={`${label}, ${word}`}
        mode={mode}
        value={value}
        locale={locale}
        {...(width == null ? {} : { width })}
        wrong={wrong}
        line={line}
        onPress={open}
        testID={id}
      />
    );
  };

  const pairID = `${testID}.pair`;
  const proposalID = `${testID}.proposal`;
  const linesID = `${testID}.lines`;
  const hasLines = Children.toArray(children).length > 0;
  return (
    <Labelled label={label}>
      <View
        style={styles.labelled}
        experimental_accessibilityOrder={
          proposal == null ? undefined : [pairID, linesID, proposalID]
        }
      >
        <View style={styles.pair} nativeID={pairID}>
          {slot('date')}
          {slot('time')}
        </View>
        {(hasLines || proposal != null) && (
          <View
            style={styles.pairLines}
            importantForAccessibility={linesQuiet ? 'no-hide-descendants' : 'auto'}
          >
            {hasLines && <View nativeID={linesID}>{children}</View>}
            {proposal != null && (
              <View nativeID={proposalID} style={hasLines && styles.proposalAfterLines}>
                {proposal}
              </View>
            )}
          </View>
        )}
      </View>
    </Labelled>
  );
}

export function SelectBox({
  label,
  value,
  placeholder,
  expanded,
  wrong = false,
  onPress,
  ref,
  testID,
}: {
  label: string;
  value: string | null;
  placeholder?: string;
  expanded?: boolean;
  wrong?: boolean;
  onPress: () => void;
  ref?: RefObject<ViewInstance | null>;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [
        styles.select,
        wrong && styles.selectWrong,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      {...(expanded == null ? {} : { accessibilityState: { expanded } })}
      accessibilityLabel={`${label}, ${value ?? placeholder ?? ''}`}
      testID={testID}
    >
      <Text
        size={16}
        weight="medium"
        accessible={false}
        style={[styles.grow, value == null && styles.secondary]}
      >
        {value ?? placeholder}
      </Text>
      <Glyph name="down" size={18} ink={tokens.colorInkSecondary} weight={2.3} />
    </Pressable>
  );
}

export function Hint({ words, said = false }: { words: string; said?: boolean }) {
  return (
    <Text
      size={13.5}
      weight={said ? 'semibold' : 'medium'}
      style={[styles.hint, !said && styles.secondary]}
    >
      {words}
    </Text>
  );
}

export interface Wall {
  date: string;
  time: string;
}

export function DatesView({
  from,
  to,
  held,
  zone,
  locale,
  startError = null,
  startLine = null,
  endError = null,
  moved = null,
  endLine = null,
  zoneTitle,
  zonesOpen,
  onZonesOpen,
  onZone,
  onPickStart,
  onPickEnd,
  startRef,
  endRef,
}: {
  from: Wall;
  to: Wall;
  /** The zone the event holds, kept in the list after another is chosen. */
  held: string;
  zone: string;
  locale: string;
  startError?: string | null;
  /** Under Starts: a time the clocks skip, or what moving the start does to Reply by (sc-3780). */
  startLine?: string | null;
  endError?: string | null;
  moved?: string | null;
  /** Under Ends instead of its hint: a time the clocks skip. */
  endLine?: string | null;
  /** The closed field's words, as the list's row names the zone; the zone itself until given. */
  zoneTitle?: string | undefined;
  zonesOpen: boolean;
  onZonesOpen: (open: boolean) => void;
  onZone: (zone: string) => void;
  onPickStart: (mode: 'date' | 'time') => void;
  onPickEnd: (mode: 'date' | 'time') => void;
  startRef?: RefObject<ViewInstance | null>;
  endRef?: RefObject<ViewInstance | null>;
}) {
  const { t } = useTranslation();

  return (
    <>
      <DatePair
        label={t('eventForm.starts')}
        at={from}
        locale={locale}
        wrong={startError != null}
        line={startError}
        {...(startRef == null ? {} : { firstRef: startRef })}
        onPick={onPickStart}
        testID="event.edit.dates.start"
      >
        {startError != null && <AlertLine text={startError} />}
        {startLine != null && <Hint words={startLine} said />}
      </DatePair>
      <DatePair
        label={t('eventForm.ends')}
        at={to}
        locale={locale}
        wrong={endError != null}
        line={endError}
        {...(endRef == null ? {} : { firstRef: endRef })}
        onPick={onPickEnd}
        testID="event.edit.dates.end"
      />
      {endError != null ? (
        <AlertLine text={endError} />
      ) : moved != null ? (
        <Hint words={moved} said />
      ) : (
        <Hint words={endLine ?? t('eventForm.endsHint')} />
      )}
      <Labelled label={t('eventForm.timeZone')}>
        <SelectBox
          label={t('eventForm.timeZone')}
          value={zoneTitle ?? zone}
          expanded={zonesOpen}
          onPress={() => onZonesOpen(!zonesOpen)}
          testID="event.edit.dates.zone"
        />
        <Hint words={t('eventForm.timesIn', { zone })} />
      </Labelled>
      {zonesOpen && (
        <ZoneChoices
          held={held}
          value={zone}
          onPick={(one) => {
            onZone(one);
            onZonesOpen(false);
          }}
          testID="event.edit.dates.zone"
        />
      )}
    </>
  );
}

export function pickerOver(
  picking: Picking | null,
  locale: string,
  onClose: () => void,
): { layer: ReactNode; onClose: () => void } | null {
  return picking == null
    ? null
    : { layer: <PickerLayer picking={picking} locale={locale} onClose={onClose} />, onClose };
}

export interface Suggested {
  key: string;
  title: string;
  line?: string | undefined;
}

export function VenueFieldsView({
  name,
  address,
  onName,
  onAddress,
  suggestions,
  onSuggestion,
  down,
  offer = null,
  errorAttempt,
  nameError = null,
  addressError = null,
  nameRef,
  addressRef,
  autoFocus = false,
  off = false,
  listInSight = false,
  afterName,
  testID,
}: {
  name: string;
  address: string;
  onName: (name: string) => void;
  onAddress: (address: string) => void;
  suggestions: readonly Suggested[];
  onSuggestion: (key: string) => void;
  down: boolean;
  /** A venue chosen in another zone: Use it or Keep the event's. */
  offer?: { zone: string; keep: string; onUse: () => void; onKeep: () => void } | null;
  errorAttempt?: unknown;
  nameError?: string | null;
  addressError?: string | null;
  nameRef?: RefObject<TextInputInstance | null>;
  addressRef?: RefObject<TextInputInstance | null>;
  autoFocus?: boolean;
  off?: boolean;
  /** Suggestions arriving with the keys up come into view under the address, and a tap on one picks nothing as they arrive (sc-123666). Each answer is a new `suggestions`, the same set again included. */
  listInSight?: boolean;
  afterName?: ReactNode;
  testID: string;
}) {
  const { t } = useTranslation();
  const optional = t('eventForm.optional');
  const below =
    suggestions.length > 0
      ? t('eventForm.venueSuggestionsBelow', { count: suggestions.length })
      : null;
  const firstSuggestion = useRef<ViewInstance>(null);
  const listed = useRef(false);
  useLayoutEffect(() => {
    if (!listInSight) return;
    const fresh = !listed.current;
    listed.current = suggestions.length > 0;
    const box = addressRef?.current ?? null;
    if (!listed.current) {
      if (!fresh && box?.isFocused() === true) fieldUnlisted();
      return;
    }
    holdPicks();
    if (box?.isFocused() === true) fieldListed(box, firstSuggestion.current, fresh);
  }, [suggestions, listInSight, addressRef]);

  return (
    <>
      <EventField
        label={t('eventForm.venueName')}
        afterField={afterName}
        optional
        error={nameError}
        errorAttempt={errorAttempt}
      >
        <BoxField
          ref={nameRef}
          value={name}
          wrong={nameError != null}
          editable={!off}
          onChangeText={onName}
          autoCorrect={false}
          returnKeyType="next"
          onSubmitEditing={() => addressRef?.current?.focus()}
          accessibilityLabel={`${t('eventForm.venueName')} · ${optional}`}
          testID={`${testID}.name`}
        />
      </EventField>
      <EventField
        label={t('eventForm.venueAddress')}
        optional
        error={addressError}
        errorAttempt={errorAttempt}
        help={down || below != null || offer != null ? undefined : t('eventForm.venueAddressHint')}
      >
        <BoxField
          ref={addressRef}
          value={address}
          wrong={addressError != null}
          editable={!off}
          autoFocus={autoFocus}
          onChangeText={onAddress}
          autoCorrect={false}
          accessibilityLabel={`${t('eventForm.venueAddress')} · ${optional}`}
          testID={`${testID}.address`}
        />
      </EventField>
      {down && <AlertLine text={t('eventForm.venueLookupDown')} />}
      {below != null && (
        <>
          <Hint words={below} />
          <RowList
            items={suggestions.map((one, index) => ({
              key: one.key,
              inset: 40,
              row: (
                <View ref={index === 0 ? firstSuggestion : undefined} collapsable={false}>
                  <Row
                    title={one.title}
                    line={one.line}
                    lead={<LineIcon name="pin" />}
                    onPress={() => {
                      if (!listInSight || !picksHeld()) onSuggestion(one.key);
                    }}
                    testID={`${testID}.suggestion.${one.title}`}
                  />
                </View>
              ),
            }))}
          />
          <AddressCredit testID={`${testID}.credit`} />
        </>
      )}
      {offer != null && (
        <EventNotice
          tone="quiet"
          words={t('eventForm.venueZoneOffer', { zone: offer.zone })}
          actions={
            <View style={styles.offer}>
              <TextAction
                label={t('eventForm.venueZoneUse', { zone: offer.zone })}
                onPress={offer.onUse}
                testID={`${testID}.useZone`}
              />
              <TextAction
                label={t('eventForm.venueZoneKeep', { zone: offer.keep })}
                onPress={offer.onKeep}
                testID={`${testID}.keepZone`}
              />
            </View>
          }
        />
      )}
    </>
  );
}

/** sc-141232: Google's logo under the last suggestion, neither a link nor a suggestion: a tap on it does nothing, and a screen reader reads Google Maps. */
function AddressCredit({ testID }: { testID: string }) {
  return (
    <>
      <RowRule inset={40} />
      <View style={styles.credit} testID={testID}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={GOOGLE_MAPS_CREDIT.name}
          testID={`${testID}.logo`}
        >
          <SvgXml
            xml={GOOGLE_MAPS_LOGO}
            width={GOOGLE_MAPS_CREDIT.width}
            height={GOOGLE_MAPS_CREDIT.height}
          />
        </View>
      </View>
    </>
  );
}

export function ArrivalNoteField({
  note,
  onNote,
  errorAttempt,
  error = null,
  autoFocus = false,
  noteRef,
  off = false,
  testID,
}: {
  note: string;
  onNote: (note: string) => void;
  errorAttempt?: unknown;
  error?: string | null;
  autoFocus?: boolean;
  noteRef?: RefObject<TextInputInstance | null>;
  off?: boolean;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <EventField
      label={t('eventForm.arrivalNote')}
      optional
      error={error}
      errorAttempt={errorAttempt}
      help={t('eventForm.arrivalNoteHint')}
    >
      <NoteBox
        ref={noteRef}
        value={note}
        onChangeText={onNote}
        autoFocus={autoFocus}
        submitting={off}
        wrong={error != null}
        accessibilityLabel={`${t('eventForm.arrivalNote')} · ${t('eventForm.optional')}`}
        accessibilityHint={t('eventForm.arrivalNoteHint')}
        testID={testID}
      />
    </EventField>
  );
}

export type Host = HostRow;

/** `keys` raises the keyboard on the name: a new row is typed in at once, a moved or removed one only read. */
type FocusNext = { to: HostFocus; keys: boolean } | null;

function remembered<T>(views: RefObject<Map<number, T>> | undefined, key: number) {
  return (view: T | null) => {
    if (view == null) views?.current.delete(key);
    else views?.current.set(key, view);
  };
}

export function HostRows({
  hosts,
  onHosts,
  errors,
  kept = false,
  focusAt = null,
  refs,
  off = false,
  saysNone = false,
  afterFirstName,
  onSaid,
  testID,
}: {
  hosts: readonly Host[];
  onHosts: (hosts: Host[]) => void;
  errors: readonly (string | null)[];
  kept?: boolean;
  focusAt?: number | null;
  refs?: RefObject<Map<number, TextInputInstance>>;
  off?: boolean;
  saysNone?: boolean;
  afterFirstName?: ReactNode;
  onSaid: (words: string) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const inputs = useRef(new Map<number, TextInputInstance>());
  const ups = useRef(new Map<number, ViewInstance>());
  const downs = useRef(new Map<number, ViewInstance>());
  const addButton = useRef<ViewInstance>(null);
  const focusNext = useRef<FocusNext>(null);
  const label = (position: number) => t('eventHosts.label', { position });

  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next == null) return;

    const { to, keys } = next;
    if (keys && to !== 'add') return focusNewField(inputs.current.get(to.key) ?? null);
    moveScreenReaderFocus(
      hostTarget<ScreenReaderTarget>(to, {
        names: inputs.current,
        ups: ups.current,
        downs: downs.current,
        add: addButton.current,
      }),
    );
  }, [hosts]);

  const apply = (change: HostsChange | null) => {
    if (change == null) return;
    focusNext.current = { to: change.focus, keys: false };
    onHosts(change.rows);
    onSaid(change.said);
  };

  return (
    <>
      <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
        {t('eventHosts.explainer')}
      </Text>
      {saysNone && hosts.length === 0 && (
        <View style={styles.noHosts} testID={`${testID}.none`}>
          <GlyphMark mark={tokens.marks.notStarted} />
          <Text size={tokens.typeBody.size} style={styles.grow}>
            {t('eventHosts.none')}
          </Text>
        </View>
      )}
      {hosts.map((host, index) => {
        const error = errors[index] ?? null;
        const named = hostCalled(host, index, t);
        const afterName = index === 0 ? afterFirstName : null;
        const ids =
          afterName == null
            ? undefined
            : {
                head: `${testID}.head`,
                name: `${testID}.name`,
                afterName: `${testID}.afterName`,
                moves: `${testID}.move`,
                error: `${testID}.error`,
              };
        const order =
          ids == null ? undefined : [ids.head, ids.name, ids.moves, ids.error, ids.afterName];

        return (
          <View key={host.key} style={styles.host} experimental_accessibilityOrder={order}>
            <View nativeID={ids?.head} style={styles.hostHead}>
              <Text size={14} weight="semibold" style={styles.grow}>
                {label(index + 1)}
              </Text>
              {!kept && !off && (
                <TextAction
                  label={t('eventHosts.remove')}
                  onPress={() => apply(removedHost(hosts, index, t))}
                  accessibilityLabel={t('eventHosts.removeNamed', { name: named })}
                  testID={`${testID}.remove.${index}`}
                />
              )}
            </View>
            <View style={styles.hostRow}>
              <View nativeID={ids?.name} style={styles.grow}>
                <BoxField
                  ref={(input) => {
                    remembered(inputs, host.key)(input);
                    remembered(refs, host.key)(input);
                  }}
                  value={host.name}
                  wrong={error != null}
                  editable={!off}
                  autoFocus={focusAt === index}
                  onChangeText={(typed) =>
                    onHosts(
                      hosts.map((one) => (one.key === host.key ? { ...one, name: typed } : one)),
                    )
                  }
                  multiline
                  scrollEnabled={false}
                  submitBehavior="blurAndSubmit"
                  autoCapitalize="words"
                  autoCorrect={false}
                  accessibilityLabel={label(index + 1)}
                  testID={`${testID}.field.${index}`}
                />
              </View>
              {!kept && !off && (
                <View nativeID={ids?.moves} style={styles.hostMoves}>
                  <MoveButton
                    ref={remembered(ups, host.key)}
                    glyph="up"
                    label={t('eventHosts.moveUp', { name: named })}
                    off={index === 0}
                    onPress={() => apply(movedHost(hosts, index, -1, t))}
                  />
                  <MoveButton
                    ref={remembered(downs, host.key)}
                    glyph="down"
                    label={t('eventHosts.moveDown', { name: named })}
                    off={index === hosts.length - 1}
                    onPress={() => apply(movedHost(hosts, index, 1, t))}
                  />
                </View>
              )}
            </View>
            {error != null && (
              <View nativeID={ids?.error}>
                <AlertLine text={error} />
              </View>
            )}
            {afterName != null && (
              <View nativeID={ids?.afterName} style={styles.hostAfterName}>
                {afterName}
              </View>
            )}
          </View>
        );
      })}
      {kept && (
        <Text size={14} weight="medium" style={[styles.secondary, styles.said]}>
          {t('eventHosts.lastHost')}
        </Text>
      )}
      {hosts.length >= HOSTS_MAXIMUM ? (
        <Text size={14} weight="medium" style={[styles.secondary, styles.said]}>
          {t('eventHosts.most', { most: HOSTS_MAXIMUM })}
        </Text>
      ) : (
        !off && (
          <TextAction
            ref={addButton}
            label={t('eventHosts.add')}
            glyph="plus"
            onPress={() => {
              const key = Math.max(HOSTS_MAXIMUM, ...hosts.map((one) => one.key + 1));
              focusNext.current = { to: { key, control: 'name' }, keys: true };
              onHosts([...hosts, { key, name: '' }]);
            }}
            testID={`${testID}.add`}
          />
        )
      )}
    </>
  );
}

function MoveButton({
  ref,
  glyph,
  label,
  off,
  onPress,
}: {
  ref: Ref<ViewInstance>;
  glyph: 'up' | 'down';
  label: string;
  off: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.move, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={label}
    >
      <Glyph
        name={glyph}
        size={18}
        ink={off ? tokens.colorInkTertiary : tokens.colorInk}
        weight={2.4}
      />
    </Pressable>
  );
}

export function TypeChoices({
  type,
  onPick,
  testID,
  closesPicker = false,
}: {
  type: EventType | null;
  onPick: (type: EventType) => void;
  testID: string;
  closesPicker?: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const word = (one: EventType) => t(`eventTypes.${one}`);
  const shown = EVENT_TYPES.filter((one) => foldedName(word(one)).includes(foldedName(typed)));

  return (
    <>
      <View style={styles.searchRow}>
        <SearchField
          typed={typed}
          off={false}
          width={null}
          onTyped={setTyped}
          onSearch={() => undefined}
          onClear={() => setTyped('')}
          label={t('eventForm.searchType')}
          testID={`${testID}.search`}
        />
      </View>
      <Choices
        items={shown.map((one) => ({ key: one, title: word(one) }))}
        on={type}
        onPick={onPick}
        testID={testID}
        closesPicker={closesPicker}
      />
    </>
  );
}

export function CurrencyView({
  code,
  choices,
  refused,
  onPick,
  closesPicker = false,
}: {
  code: string;
  choices: readonly { code: string; name: string }[];
  refused: boolean;
  onPick: (code: string) => void;
  closesPicker?: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const { shown, unmatched } = currencyMatches(choices, typed);
  const none = unmatched == null ? null : t('eventEdit.noCurrency', { typed: unmatched });

  useReadOut(none);

  return (
    <>
      {refused && <EventNotice tone="broken" words={t('eventEdit.currencyInUse')} interrupts />}
      <View style={styles.searchRow}>
        <SearchField
          typed={typed}
          off={false}
          width={null}
          onTyped={setTyped}
          onSearch={() => undefined}
          onClear={() => setTyped('')}
          label={t('orgGeneral.searchCurrency')}
          testID="event.edit.currency.search"
        />
      </View>
      {none == null ? (
        <Choices
          items={shown.map((one) => ({ key: one.code, title: `${one.code} · ${one.name}` }))}
          on={code}
          onPick={onPick}
          testID="event.edit.currency"
          closesPicker={closesPicker}
        />
      ) : (
        <View style={styles.none} testID="event.edit.currency.none">
          <Text size={15} weight="medium">
            {none}
          </Text>
          <TextAction label={t('eventsSearch.clearSearch')} onPress={() => setTyped('')} />
        </View>
      )}
    </>
  );
}

export function NameView({
  name,
  error,
  errorAttempt,
  count,
  most,
  onName,
  nameRef,
}: {
  name: string;
  errorAttempt?: unknown;
  error: string | null;
  count: number;
  most: number;
  onName: (name: string) => void;
  nameRef?: RefObject<TextInputInstance | null>;
}) {
  const { t } = useTranslation();

  return (
    <EventField
      label={t('eventForm.name')}
      error={error}
      errorAttempt={errorAttempt}
      help={t('eventForm.nameCount', { count, most })}
    >
      <BoxField
        ref={nameRef}
        value={name}
        wrong={error != null}
        autoFocus
        onChangeText={onName}
        accessibilityLabel={t('eventForm.name')}
        testID="event.edit.name.field"
      />
    </EventField>
  );
}

export type Position = 'top' | 'middle' | 'bottom';

export const POSITION_AT: Record<Position, number> = {
  top: 0,
  middle: COVER_MIDDLE,
  bottom: 100,
};

export function CoverPreview({ photo, meshKey }: { photo: ReactNode | null; meshKey: string }) {
  return (
    <View
      style={styles.preview}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {photo ?? <EventMesh event={{ mesh: meshFor(meshKey), photo: null }} />}
    </View>
  );
}

export function CoverUpload({
  refused = null,
  off = false,
  kind,
  onUpload,
  testID,
}: {
  refused?: string | null;
  off?: boolean;
  kind?: 'secondary';
  onUpload: () => void;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <>
      {refused != null ? (
        <EventNotice tone="broken" words={refused} interrupts />
      ) : (
        <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
          {t('eventCover.meshLine')}
        </Text>
      )}
      {!off && (
        <Pill
          label={t('eventCover.upload')}
          {...(kind == null ? {} : { kind })}
          glyph="camera"
          onPress={onUpload}
          testID={testID}
        />
      )}
      <Hint words={t('eventCover.accepted')} />
    </>
  );
}

export function CoverPhotoFields({
  position,
  onPosition,
  described,
  onDescribed,
  count,
  most,
  describeError = null,
  describeAttempt,
  describeRef,
  whole = false,
  guestsCanOpen = false,
  onGuestsCanOpen = () => undefined,
  switchRef,
  changeRef,
  onChange,
  onRemove,
  off = false,
}: {
  position: Position;
  onPosition: (position: Position) => void;
  described: string;
  onDescribed: (described: string) => void;
  count: number;
  most: number;
  describeError?: string | null;
  describeAttempt?: unknown;
  describeRef?: RefObject<TextInputInstance | null>;
  /** There is more of the picture than its frame shows, so guests may be let open it (sc-203585). */
  whole?: boolean;
  guestsCanOpen?: boolean;
  onGuestsCanOpen?: (on: boolean) => void;
  switchRef?: RefObject<ViewInstance | null>;
  changeRef?: RefObject<ViewInstance | null>;
  onChange: () => void;
  onRemove: () => void;
  off?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <>
      <TextAction
        ref={changeRef}
        label={t('eventCover.change')}
        glyph="camera"
        off={off}
        onPress={onChange}
        testID="event.edit.cover.change"
      />
      <PositionSlider position={position} onPosition={onPosition} off={off} />
      <EventField
        label={t('eventCover.describe')}
        optional
        error={describeError}
        errorAttempt={describeAttempt}
        help={t(guestsCanOpen && whole ? 'eventCover.describeCardHint' : 'eventCover.describeHint')}
      >
        <BoxField
          ref={describeRef}
          value={described}
          wrong={describeError != null}
          onChangeText={onDescribed}
          submitting={off}
          multiline
          accessibilityLabel={`${t('eventCover.describe')} · ${t('eventForm.optional')}`}
          testID="event.edit.cover.describe"
        />
      </EventField>
      <Text size={13.5} weight="medium" style={[styles.secondary, styles.hint, styles.figures]}>
        {t('eventCover.describeCount', { count, most })}
      </Text>
      {whole && (
        <View style={styles.switchRow}>
          <View style={styles.switchWords}>
            <Text size={15} weight="semibold" accessible={false}>
              {t('eventCover.guestsCanOpen')}
            </Text>
            <Hint words={t('eventCover.guestsCanOpenLine')} />
          </View>
          <OnOffSwitch
            ref={switchRef}
            on={guestsCanOpen}
            words={{ on: t('eventCover.on'), off: t('eventCover.off') }}
            label={t('eventCover.guestsCanOpen')}
            hint={t('eventCover.guestsCanOpenLine')}
            disabled={off}
            steady
            onChange={onGuestsCanOpen}
            testID="event.edit.cover.guests"
          />
        </View>
      )}
      <TextAction
        label={t('eventCover.remove')}
        removes
        off={off}
        consequence={t('eventCover.removeLine')}
        onPress={onRemove}
        testID="event.edit.cover.remove"
      />
    </>
  );
}

const POSITIONS: readonly Position[] = ['top', 'middle', 'bottom'];

/** Top to Bottom in three stops, as the board draws it; a screen reader moves it a stop at a time. */
function PositionSlider({
  position,
  onPosition,
  off,
}: {
  position: Position;
  onPosition: (position: Position) => void;
  off: boolean;
}) {
  const { t } = useTranslation();
  const at = POSITIONS.indexOf(position);
  const showing = t(`eventCover.showing_${position}`);
  const step = (by: number) => {
    if (off) return;
    const next = POSITIONS[Math.min(2, Math.max(0, at + by))];
    if (next != null) onPosition(next);
  };

  return (
    <View style={styles.slider}>
      <Text size={14} weight="semibold" style={styles.label}>
        {t('eventCover.position')}
      </Text>
      <View style={styles.track}>
        <View
          style={styles.track}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('eventCover.position')}
          accessibilityValue={{ text: showing }}
          accessibilityState={{ disabled: off }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(action) =>
            step(action.nativeEvent.actionName === 'increment' ? 1 : -1)
          }
          testID="event.edit.cover.position"
        >
          <View style={styles.rail} />
          <View style={styles.stops}>
            {POSITIONS.map((one) => (
              <View key={one} style={styles.stop}>
                {one === position && <View style={styles.knob} />}
              </View>
            ))}
          </View>
        </View>
        <View
          style={styles.stops}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {POSITIONS.map((one) => (
            <Pressable
              key={one}
              onPress={() => onPosition(one)}
              disabled={off}
              style={styles.stop}
            />
          ))}
        </View>
      </View>
      <View style={styles.ends}>
        <Text size={13.5} weight="medium" style={[styles.grow, styles.secondary]}>
          {t('eventCover.top')}
        </Text>
        <Text size={13.5} weight="medium" style={styles.secondary}>
          {t('eventCover.bottom')}
        </Text>
      </View>
      <Hint words={showing} />
    </View>
  );
}

/** The arrival note's box: BoxField's look, four lines tall at first, growing to ten and then scrolling inside. */
export function NoteBox({
  wrong = false,
  accessibilityLabel,
  tallest,
  ...rest
}: TextFieldProps & {
  accessibilityLabel: string;
  /** Shorter than its ten lines where what sits under it must share the space above the keys: `noteBoxTallest`. */
  tallest?: number | null;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <TextField
      {...rest}
      multiline
      scrollEnabled
      accessibilityLabel={accessibilityLabel}
      wrong={wrong}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        styles.noteBox,
        (focused || wrong) && styles.noteBoxLit,
        tallest != null && { maxHeight: tallest },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  searchRow: { flexDirection: 'row' },
  none: { gap: tokens.spaceSm, paddingVertical: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  pressed: { opacity: tokens.opacityPressed },
  figures: { fontVariant: ['tabular-nums'] },
  noteBox: {
    minHeight: NOTE_SHORTEST,
    maxHeight: NOTE_TALLEST,
    paddingLeft: 14.5,
    paddingRight: 10.5,
    borderWidth: 1.5,
    borderRadius: tokens.radiusInset,
    lineHeight: NOTE_LINE,
    textAlignVertical: 'top',
    ...weight('medium'),
  },
  noteBoxLit: { paddingLeft: tokens.spacePillEnd, paddingRight: tokens.spaceMd, borderWidth: 2 },
  labelled: { gap: 7 },
  pairLines: { gap: tokens.spaceXs },
  proposalAfterLines: { marginTop: tokens.spaceLg - tokens.spaceXs },
  label: { lineHeight: 14 * 1.3 },
  hint: { lineHeight: 13.5 * 1.4 },
  said: { lineHeight: 14 * 1.45 },
  lines: { lineHeight: 15 * 1.45 },
  pair: { flexDirection: 'row', gap: tokens.spaceSm },
  select: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingLeft: 14.5,
    paddingRight: 12.5,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 14,
  },
  selectWrong: { borderWidth: 2, borderColor: tokens.colorBroken, paddingLeft: 14 },
  offer: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxl },
  credit: { flexDirection: 'row', paddingLeft: 40, paddingTop: 10, paddingBottom: 5 },
  host: { gap: tokens.spaceHair },
  noHosts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  hostHead: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  hostMoves: { flexDirection: 'row', gap: tokens.spaceSm },
  hostAfterName: { marginTop: tokens.spaceLg - tokens.spaceHair },
  move: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  preview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  switchWords: { flex: 1, minWidth: 0, gap: tokens.spaceXs },
  slider: { gap: tokens.spaceXxs },
  track: { height: tokens.sizeHit, justifyContent: 'center' },
  rail: { height: 6, borderRadius: 3, backgroundColor: tokens.colorNeutralFill },
  stops: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: -tokens.spaceSm,
  },
  stop: { width: tokens.sizeHit, alignItems: 'center', justifyContent: 'center' },
  knob: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
  },
  ends: { flexDirection: 'row' },
});
