import { type GuestRoom } from '@soirely/api-client';
import {
  type BatchCapacity,
  type ContactNumber,
  GUEST_NAME_MAXIMUM,
  type PastedGuestReview,
  type PickedPerson,
  type ReadOnlyRefusal,
  type ReviewRow,
  batchCapacityOf,
  countryChoices,
  formatPhone,
  contactsAddFailureOf,
  contactsBody,
  limitLiftLine,
  numberFields,
  peopleCeilingWords,
  peopleIn,
  peopleLimitLift,
  peopleLimitWords,
  planRoom,
  reviewCounts,
  reviewRowsOf,
  rowProblems,
  savedAs,
  stepPlaces,
  toFix,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { contactPicker } from '../../modules/contact-picker/index.ts';
import { api } from '../api.ts';
import { contactNumberLabel } from '../contactNumberLabel.ts';
import { currentLocale } from '../i18n/index.ts';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { matches } from '../kit/orgSwitcher.ts';
import { sendingName } from '../kit/readOut.ts';
import { tokens } from '../theme/tokens.ts';
import { AlertLine } from './AlertLine.tsx';
import { Amber, AmberLine } from './Amber.tsx';
import { ContactsRaisedDetails } from './ContactsRaisedDetails.tsx';
import { SearchField } from './EventsSearch.tsx';
import { Field, TextField, focusChecked } from './Field.tsx';
import { DoneLine, SheetBody, SheetLayer } from './FormLayers.tsx';
import { Glyph } from './Glyph.tsx';
import { LineIcon } from './AccountCard.tsx';
import { PhoneEntry } from './PhoneEntry.tsx';
import { blurOnPurpose } from './keyboardWatch.ts';
import { RadioMark } from './RadioMark.tsx';
import { sayThenMove, useReadOut, useSendingWords } from './ReadOut.tsx';
import {
  moveScreenReaderFocus,
  type ScreenReaderTarget,
  useScreenReaderOn,
} from './screenReaderFocus.ts';
import { ReadOnlyRefusalLayer } from './ReadOnlyRefusal.tsx';
import { Pill } from './SettingsParts.tsx';
import { type AskProps, ASK_WIDTH, FocusedScreen } from './SummaryOverlays.tsx';
import { TextAction, TurningMark } from './SummaryRows.tsx';
import { Text } from './Text.tsx';
import { AskOwner, useOwnerAsk } from './AskOwner.tsx';
import { WholeWords } from './Title.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { useSignedIn } from '../signedIn.ts';

type Opener = RefObject<ScreenReaderTarget | null>;

/** Whether this build has the contact picker: one made before it was added has no From contacts. */
export const contactsPickable = contactPicker != null;

export type PickOutcome =
  | { kind: 'picked'; people: PickedPerson[]; refused: boolean }
  | { kind: 'choose' }
  | { kind: 'nothing'; refused: boolean };

/** iOS's picker, many at once, and Android 17 and later's the same; on older Android the Contacts permission asked once, then Choose people, or the one-person picker once refused. */
export async function pickContacts(): Promise<PickOutcome> {
  if (contactPicker == null) return { kind: 'nothing', refused: false };

  try {
    if (Platform.OS === 'ios' || contactPicker.canPickMany?.())
      return picked(await contactPicker.pickMany(), false);
    if (contactPicker.allowed()) return { kind: 'choose' };
    if (!contactPicker.asked() && (await contactPicker.ask())) return { kind: 'choose' };
    const one = await contactPicker.pickOne();

    return picked(one == null ? [] : [one], true);
  } catch {
    return { kind: 'nothing', refused: false };
  }
}

function picked(people: PickedPerson[], refused: boolean): PickOutcome {
  return people.length === 0 ? { kind: 'nothing', refused } : { kind: 'picked', people, refused };
}

/** A focused screen whose verb is pinned at its foot, over the keys while typing. */
function PinnedScreen({
  open,
  title,
  opener,
  onCancel,
  ask,
  over,
  foot,
  scrollRef,
  children,
  testID,
}: {
  open: boolean;
  title: string;
  opener: Opener;
  onCancel: () => void;
  ask?: AskProps | null;
  over?: { layer: ReactNode; onClose: () => void } | null;
  foot: ReactNode;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  children: ReactNode;
  testID: string;
}) {
  const insets = useSafeAreaInsets();

  return (
    <FocusedScreen
      open={open}
      title={title}
      verb={null}
      onCancel={onCancel}
      cancelTestID={`${testID}.cancel`}
      opener={opener}
      ask={ask ?? null}
      over={over ?? null}
      fills
      testID={testID}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {foot != null && (
        <View style={[styles.foot, { paddingBottom: Math.max(12, insets.bottom > 0 ? 12 : 34) }]}>
          {foot}
        </View>
      )}
    </FocusedScreen>
  );
}

function CheckRow({
  label,
  line,
  on,
  onPress,
  testID,
}: {
  label: string;
  line: string | null;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={line == null ? label : `${label}, ${line}`}
      testID={testID}
    >
      <View style={[styles.box, on && styles.boxOn]}>
        {on && <Glyph name="tick" size={15} ink={tokens.colorInkOnDark} weight={3} />}
      </View>
      <View style={styles.grow}>
        <Text size={16} weight="semibold" accessible={false}>
          {label}
        </Text>
        {line != null && (
          <Text
            size={14}
            weight="medium"
            accessible={false}
            style={[styles.secondary, styles.figures]}
          >
            {line}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function shownNumber(person: PickedPerson): string | null {
  const mobile = person.numbers.find((one) => one.kind === 'mobile') ?? person.numbers[0];

  return mobile?.number ?? null;
}

/** Android, once the Contacts permission is given: Choose people, only the ticked ones sent on to the review list. */
export function ChoosePeople({
  open,
  opener,
  onClose,
  onReview,
}: {
  open: boolean;
  opener: Opener;
  onClose: () => void;
  onReview: (people: PickedPerson[]) => void;
}) {
  const { t } = useTranslation();
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const [typed, setTyped] = useState('');
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const [tries, setTries] = useState(0);
  const count = ticked.size;
  const refusedWords = tries > 0 && count === 0 ? t('fromContacts.tickOne') : null;
  useReadOut(open ? t('fromContacts.picked', { count }) : null);
  useReadOut(open ? refusedWords : null, { interrupts: true, answer: tries });

  useEffect(() => {
    if (!open || contactPicker == null) return;
    let live = true;
    contactPicker
      .list()
      .then((all) => {
        if (live) setPeople(all);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open]);

  const review = () => {
    if (count === 0) {
      setTries((was) => was + 1);
      return;
    }
    onReview(people.filter((_, at) => ticked.has(at)));
  };

  return (
    <PinnedScreen
      open={open}
      title={t('fromContacts.choosePeople')}
      opener={opener}
      onCancel={onClose}
      foot={
        <View style={styles.footParts}>
          {refusedWords != null && <AlertLine text={refusedWords} />}
          <Pill
            label={t('fromContacts.review', { count })}
            grows
            onPress={review}
            testID="guests.android.review"
          />
        </View>
      }
      testID="guests.android"
    >
      <SearchField
        typed={typed}
        off={false}
        width={null}
        onTyped={setTyped}
        onSearch={() => undefined}
        onClear={() => setTyped('')}
        label={t('fromContacts.search')}
        testID="guests.android.search"
      />
      <Text size={15} weight="semibold" style={styles.figures}>
        {t('fromContacts.picked', { count })}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
        {t('fromContacts.onlyTicked')}
      </Text>
      <View>
        {people.map((person, at) =>
          matches(person.name, typed) ? (
            <CheckRow
              key={`${at}`}
              label={person.name}
              line={shownNumber(person)}
              on={ticked.has(at)}
              onPress={() => {
                const next = new Set(ticked);
                if (next.has(at)) next.delete(at);
                else next.add(at);
                setTicked(next);
                setTries(0);
              }}
              testID={`guests.android.${at}`}
            />
          ) : null,
        )}
      </View>
    </PinnedScreen>
  );
}

function Stepper({
  count,
  onChange,
  name,
}: {
  count: number;
  onChange: (count: number) => void;
  name: string;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState<number | undefined>(undefined);

  return (
    <View style={styles.stepper}>
      <View style={styles.grow} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
        <WholeWords size={15} start={15 * fontScale} room={room} weight="medium">
          {t('fromContacts.places')}
        </WholeWords>
      </View>
      <Pressable
        onPress={count > 0 ? () => onChange(stepPlaces(count, -1)) : undefined}
        disabled={count === 0}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ disabled: count === 0 }}
        accessibilityLabel={t('fromContacts.fewer', { name })}
      >
        <View
          style={[
            styles.minus,
            { backgroundColor: count > 0 ? tokens.colorAccentText : tokens.colorInkTertiary },
          ]}
        />
      </Pressable>
      <Text
        size={17}
        weight="bold"
        style={[styles.figures, styles.stepCount]}
        accessibilityLabel={t('fromContacts.placesNow', { count })}
      >
        {String(count)}
      </Text>
      <Pressable
        onPress={() => onChange(stepPlaces(count, 1))}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('fromContacts.more', { name })}
      >
        <Glyph name="plus" size={18} ink={tokens.colorAccentText} weight={2.4} />
      </Pressable>
    </View>
  );
}

function Pills({ fix, listed }: { fix: boolean; listed: boolean }) {
  const { t } = useTranslation();

  return (
    <>
      {fix && (
        <View style={[styles.pill, styles.pillFix]}>
          <Glyph name="alert" size={13} ink={tokens.colorBroken} weight={2.4} />
          <Text size={12.5} weight="semibold" style={styles.broken}>
            {t('fromContacts.toFix')}
          </Text>
        </View>
      )}
      {listed && (
        <View style={[styles.pill, styles.pillListed]}>
          <Glyph name="alert" size={13} ink={tokens.colorAttentionText} weight={2.4} />
          <Text size={12.5} weight="semibold" style={styles.attention}>
            {t('fromContacts.onList')}
          </Text>
        </View>
      )}
    </>
  );
}

type Failure = 'failed' | 'offline' | null;

/** The review list (sc-7579): a card each, its problem on the card; nothing is added until Add, then every row or none. */
export type GuestReviewInput =
  | { source: 'contacts'; people: readonly PickedPerson[] }
  | { source: 'pasted'; list: PastedGuestReview };

export function GuestBatchReview({
  open,
  input,
  eventId,
  eventName,
  organisationCountry,
  listedNames,
  billing,
  opener,
  onClose,
  onAdded,
  onPickAgain,
}: {
  open: boolean;
  input: GuestReviewInput;
  eventId: string;
  eventName: string;
  organisationCountry: string;
  /** Everyone on the list, guests and companions, for the duplicate warning. */
  listedNames: readonly string[];
  /** Holds billing.manage, so past the plan it says the plan cannot be changed here. */
  billing: boolean;
  opener: Opener;
  onClose: () => void;
  onAdded: (count: number) => void;
  onPickAgain: () => void;
}) {
  const { t } = useTranslation();
  const pasted = input.source === 'pasted';
  const [first] = useState(() =>
    input.source === 'pasted'
      ? { rows: input.list.rows, picked: input.list.rows.length }
      : reviewRowsOf(input.people, organisationCountry),
  );
  const lastKept = input.source === 'pasted' ? input.list.lastKept : null;
  const [rows, setRows] = useState<ReviewRow[]>(first.rows);
  const [room, setRoom] = useState<GuestRoom | null>(null);
  const [capacityAnswer, setCapacityAnswer] = useState<BatchCapacity | null>(null);
  const [pressed, setPressed] = useState(false);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState<Failure>(null);
  const [refused, setRefused] = useState<'plan' | BatchCapacity | null>(null);
  const [readOnly, setReadOnly] = useState<ReadOnlyRefusal | null>(null);
  const { organisation } = useSignedIn();
  const [choosing, setChoosing] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const names = useRef(new Map<string, TextInputInstance>());
  const numbers = useRef(new Map<string, TextInputInstance>());
  const emails = useRef(new Map<string, TextInputInstance>());
  const scroll = useRef<ScrollViewInstance>(null);
  const refusal = useRef<ViewInstance>(null);
  const roomRead = useRef(0);
  const readerOn = useScreenReaderOn();
  const fixSaid = useRef(() => {});
  const count = rows.length;
  const sendingSaid = useSendingWords(adding ? t('fromContacts.adding', { count }) : undefined);
  const problems = reviewCounts(rows, listedNames);
  const companions = rows.reduce((sum, row) => sum + row.places, 0);
  const onEvent = capacityAnswer?.onEvent ?? room?.people ?? 0;
  const addingPeople = peopleIn(rows);
  const capacity = batchCapacityOf(onEvent, addingPeople, capacityAnswer?.ceiling ?? room?.ceiling);
  const plan =
    room == null || capacity != null
      ? null
      : planRoom({ allowed: room.allowed, people: onEvent }, addingPeople);
  const lift = room == null || plan?.over !== true ? null : peopleLimitLift(room, plan.after);
  const liftLine = lift == null ? null : limitLiftLine({ limit: 'guests_per_event', lift }, t);
  const countryName = (code: string) =>
    countryChoices(currentLocale()).find((one) => one.code === code)?.name ?? code;
  const numberLabel = (one: ContactNumber, at: number) =>
    pasted ? t('pastedGuests.numberInLine', { index: at + 1 }) : contactNumberLabel(one, t);
  const shown = (one: ContactNumber) => (pasted ? formatPhone(one.number) : one.number);
  const addStarted = useRef(false);

  useEffect(() => {
    let live = true;
    const readId = ++roomRead.current;
    api
      .guestRoom(eventId)
      .then((read) => {
        if (live && roomRead.current === readId) setRoom(read);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [eventId]);

  useEffect(() => () => fixSaid.current(), []);

  useEffect(() => {
    if (failed == null) return;
    scroll.current?.scrollTo({ y: 0, animated: false });
    const moved = setTimeout(() => moveScreenReaderFocus(refusal.current), 300);
    return () => clearTimeout(moved);
  }, [failed]);

  const firstProblem = () => {
    const row =
      rows.find((one) => toFix(rowProblems(one, rows, listedNames))) ??
      rows.find((one) => rowProblems(one, rows, listedNames).listed);
    if (row == null) return;
    const own = rowProblems(row, rows, listedNames);
    const field =
      own.name != null
        ? names.current.get(row.key)
        : own.number
          ? numbers.current.get(row.key)
          : own.email
            ? emails.current.get(row.key)
            : names.current.get(row.key);
    if (field != null) focusChecked({ current: field });
  };

  const owners = useOwnerAsk(
    capacity != null || room?.organisationId == null
      ? null
      : {
          organisationId: room.organisationId,
          limit: 'guests_per_event',
          ...(lift == null || plan == null ? {} : { needed: plan.after }),
        },
    eventId,
  );

  async function add() {
    if (addStarted.current) return;
    if (problems.fix > 0) {
      reportRefusal();
      setPressed(true);
      fixSaid.current();
      if (readerOn)
        fixSaid.current = sayThenMove(
          t('fromContacts.fixRows', { count: problems.fix }),
          firstProblem,
        );
      else firstProblem();
      return;
    }
    if (capacity != null || plan?.over === true) {
      setRefused(capacity ?? 'plan');
      return;
    }
    setFailed(null);
    addStarted.current = true;
    setAdding(true);
    try {
      const body = contactsBody(rows);
      const added = await (pasted
        ? api.addGuestsFromPaste(eventId, body)
        : api.addGuestsFromContacts(eventId, body));
      leaves.release();
      await sendingSaid();
      onAdded(added);
    } catch (error) {
      const failure = contactsAddFailureOf(error, t, organisation?.name ?? '');
      if (failure.kind === 'readOnly') setReadOnly(failure.refusal);
      else if (failure.kind === 'capacity') {
        setCapacityAnswer(failure.capacity);
        setRefused(failure.capacity);
      } else if (failure.kind === 'planLimit') {
        roomRead.current += 1;
        const freshRoom = failure.room ?? (await api.guestRoom(eventId).catch(() => null));
        const refusedRoom = freshRoom ?? room;
        if (refusedRoom == null) {
          setFailed('failed');
        } else {
          setRoom(refusedRoom);
          if (freshRoom != null) setCapacityAnswer(null);
          setRefused('plan');
        }
      } else setFailed(failure.kind);
      addStarted.current = false;
      setAdding(false);
    }
  }

  const change = (key: string, next: Partial<ReviewRow>) => {
    setRows((was) => was.map((row) => (row.key === key ? { ...row, ...next } : row)));
    setFailed(null);
  };
  const remove = (key: string) => setRows((was) => was.filter((row) => row.key !== key));
  const leaves = useLeaveAsk(open && rows.length > 0, () => setDiscarding(true), onClose, adding);
  const discard: AskProps | null = discarding
    ? {
        title: t(pasted ? 'pastedGuests.discardTitle' : 'fromContacts.discardTitle', { count }),
        line: t(pasted ? 'pastedGuests.discardLine' : 'fromContacts.discardLine'),
        keep: { label: t('fromContacts.keepReviewing'), testID: 'guests.review.keep' },
        confirm: {
          label: t('fromContacts.discard'),
          removes: true,
          testID: 'guests.review.discard',
        },
        onKeep: () => {
          setDiscarding(false);
          leaves.keep();
        },
        onConfirm: () => {
          setDiscarding(false);
          leaves.discard();
        },
        width: ASK_WIDTH,
      }
    : null;
  const choosingRow = rows.find((row) => row.key === choosing) ?? null;
  const refusalWords =
    failed === 'offline'
      ? { said: t('guestList.offlineRefused'), kept: t('fromContacts.offlineKept') }
      : { said: t('guestList.notAdded'), kept: t('fromContacts.everyoneKept') };
  const way = billing ? (
    <AmberLine ink text={t('limitReached.inApp')} />
  ) : room == null || room.organisationId == null || room.onContract ? null : (
    <AskOwner ask={owners.ask} onPress={owners.press} testID="guests.review.ask" />
  );
  const planWords =
    plan == null || room == null
      ? null
      : peopleLimitWords({ ...room, allowed: plan.allowed, count: plan.after }, t);
  const wall =
    capacity != null
      ? {
          ...peopleCeilingWords(capacity.ceiling, capacity.after, t),
          excess: capacity.after - capacity.ceiling,
        }
      : plan?.over === true && planWords != null
        ? { ...planWords, excess: plan.after - plan.allowed }
        : null;
  const refusedWords =
    refused == null
      ? null
      : refused === 'plan'
        ? planWords
        : peopleCeilingWords(refused.ceiling, refused.after, t);
  const refusedOnEvent = typeof refused === 'object' && refused != null ? refused.onEvent : onEvent;

  const foot =
    rows.length === 0 ? null : (
      <View style={styles.footParts}>
        {pressed && problems.fix > 0 && (
          <AlertLine text={t('fromContacts.fixRows', { count: problems.fix })} />
        )}
        {plan != null && !plan.over && <RoomLeft room={plan.room} />}
        {wall != null && (
          <Amber title={wall.title} testID="guests.review.limit">
            {wall.raised != null && <AmberLine ink text={wall.raised} />}
            <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
              {wall.figure}
            </Text>
            <AmberLine
              ink
              text={t('fromContacts.makeRoom', {
                event: eventName,
                listed: onEvent,
                count: wall.excess,
              })}
            />
            <AmberLine ink text={`· ${t('fromContacts.removeRows')}`} />
            <AmberLine ink text={`· ${t('fromContacts.removeOnWeb')}`} />
            {liftLine != null && <AmberLine ink text={liftLine} />}
            {capacity == null && way}
          </Amber>
        )}
        {adding ? (
          <View
            style={styles.busy}
            accessible
            accessibilityRole="button"
            accessibilityState={{ busy: true, disabled: true }}
            accessibilityLabel={sendingName(
              Platform.OS,
              t('fromContacts.add', { count }),
              t('fromContacts.adding', { count }),
            )}
          >
            <TurningMark side={18} />
            <Text size={16} weight="semibold" accessible={false} style={styles.white}>
              {t('fromContacts.adding', { count })}
            </Text>
          </View>
        ) : (
          <Pill
            label={t('fromContacts.add', { count })}
            grows
            onPress={() => void add()}
            testID="guests.review.add"
          />
        )}
      </View>
    );

  return (
    <PinnedScreen
      open={open}
      title={t(pasted ? 'pastedGuests.title' : 'fromContacts.title')}
      opener={opener}
      onCancel={() => leaves.leave()}
      ask={discard}
      over={
        choosingRow != null
          ? {
              layer: (
                <SheetLayer onClose={() => setChoosing(null)} label={t('guestList.cancel')}>
                  <SheetBody
                    title={t('fromContacts.chooseNumber')}
                    close={t('guestList.cancel')}
                    onClose={() => setChoosing(null)}
                  >
                    <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
                      {t('fromContacts.onlyChosen')}
                    </Text>
                    <View accessibilityRole="radiogroup">
                      {choosingRow.numbers.map((n, at) => (
                        <Pressable
                          key={`${at}`}
                          onPress={() =>
                            change(choosingRow.key, {
                              numberAt: at,
                              ...numberFields(n.number, organisationCountry),
                            })
                          }
                          style={({ pressed: down }) => [styles.numberRow, down && styles.pressed]}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: choosingRow.numberAt === at }}
                          accessibilityLabel={`${shown(n)}, ${numberLabel(n, at)}`}
                          testID={`guests.review.number.${at}`}
                        >
                          <LineIcon name="phone" />
                          <View style={styles.grow}>
                            <Text
                              size={16}
                              weight="semibold"
                              accessible={false}
                              style={styles.figures}
                            >
                              {shown(n)}
                            </Text>
                            <Text
                              size={14}
                              weight="medium"
                              accessible={false}
                              style={styles.secondary}
                            >
                              {numberLabel(n, at)}
                            </Text>
                          </View>
                          <RadioMark on={choosingRow.numberAt === at} />
                        </Pressable>
                      ))}
                    </View>
                    <Pill
                      label={t('fromContacts.useThisNumber')}
                      grows
                      onPress={() => setChoosing(null)}
                      testID="guests.review.number.use"
                    />
                  </SheetBody>
                </SheetLayer>
              ),
              onClose: () => setChoosing(null),
            }
          : readOnly != null
            ? {
                layer: (
                  <ReadOnlyRefusalLayer
                    refusal={readOnly}
                    billing={billing}
                    onBack={() => setReadOnly(null)}
                    testID="guests.review.readOnly"
                  />
                ),
                onClose: () => setReadOnly(null),
              }
            : refusedWords != null
              ? {
                  layer: (
                    <SheetLayer
                      onClose={() => setRefused(null)}
                      label={t('fromContacts.backToList')}
                      alert
                    >
                      <SheetBody
                        title={t('fromContacts.notAddedTitle')}
                        close={t('fromContacts.backToList')}
                        onClose={() => setRefused(null)}
                      >
                        <Refused
                          line={
                            companions === 0
                              ? t('fromContacts.notAddedLinePeople', {
                                  count,
                                  event: eventName,
                                  listed: t('fromContacts.notAddedListed', {
                                    count: refusedOnEvent,
                                  }),
                                })
                              : t('fromContacts.notAddedLine', {
                                  count,
                                  companions: t('fromContacts.notAddedCompanions', {
                                    count: companions,
                                  }),
                                  event: eventName,
                                  listed: t('fromContacts.notAddedListed', {
                                    count: refusedOnEvent,
                                  }),
                                })
                          }
                          limit={refusedWords}
                          liftLine={refused === 'plan' ? liftLine : null}
                          way={refused === 'plan' ? way : null}
                        />
                        <Pill
                          label={t('fromContacts.backToList')}
                          grows
                          onPress={() => setRefused(null)}
                          testID="guests.review.backToList"
                        />
                      </SheetBody>
                    </SheetLayer>
                  ),
                  onClose: () => setRefused(null),
                }
              : null
      }
      foot={foot}
      scrollRef={scroll}
      testID="guests.review"
    >
      {rows.length === 0 ? (
        <View style={styles.removed}>
          <Text size={17} weight="semibold" style={styles.lines}>
            {t(pasted ? 'pastedGuests.allRemoved' : 'fromContacts.allRemoved')}
          </Text>
          {!pasted && (
            <Pill
              label={t('fromContacts.pickAgain')}
              grows
              kind="secondary"
              glyph="users"
              height={48}
              full={false}
              onPress={onPickAgain}
              testID="guests.review.pickAgain"
            />
          )}
        </View>
      ) : (
        <>
          {failed != null && (
            <View
              ref={refusal}
              style={styles.tight}
              accessible
              accessibilityRole="alert"
              accessibilityLabel={`${refusalWords.said} ${refusalWords.kept}`}
              testID={`guests.review.${failed}`}
            >
              <AlertLine text={refusalWords.said} />
              <AmberLine text={refusalWords.kept} />
            </View>
          )}
          <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
            {t(pasted ? 'pastedGuests.intro' : 'fromContacts.intro', { count })}
          </Text>
          {lastKept != null && (
            <Amber title={null} testID="guests.review.over250">
              <AmberLine ink text={t('pastedGuests.only250', { name: lastKept })} />
            </Amber>
          )}
          {first.picked > first.rows.length && (
            <Amber title={t('fromContacts.only250')}>
              <AmberLine text={t('fromContacts.firstOf', { picked: first.picked })} />
            </Amber>
          )}
          {(problems.fix > 0 || problems.listed > 0) && (
            <Pressable
              onPress={firstProblem}
              style={({ pressed: down }) => [styles.summary, down && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={summaryOf(t, problems)}
              testID="guests.review.problems"
            >
              <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
              <Text size={14.5} weight="semibold" accessible={false} style={styles.grow}>
                {summaryOf(t, problems)}
              </Text>
              <Glyph name="chevron" size={15} ink={tokens.colorInkTertiary} weight={2.3} />
            </Pressable>
          )}
          {rows.map((row, index) => {
            const own = rowProblems(row, rows, listedNames);
            const fix = toFix(own);
            const saved = savedAs(row);
            const numberAtRow = row.numbers[row.numberAt];
            const named = row.name.trim() === '' ? t('account.fullName') : row.name.trim();
            const nameError =
              own.name === 'blank'
                ? t('fromContacts.nameBlank')
                : own.name === 'tooLong'
                  ? t('guestList.nameTooLong', { most: GUEST_NAME_MAXIMUM })
                  : undefined;
            const numberError = own.number
              ? t('fromContacts.unreadable', { country: countryName(row.country) })
              : null;
            const emailError = own.email ? t('forms.emailShape') : undefined;
            const errors = [nameError, numberError, emailError].filter((one) => one != null);
            return (
              <View
                key={row.key}
                style={[styles.card, fix && styles.cardFix]}
                testID={`guests.review.${index}`}
              >
                <View style={styles.cardTop}>
                  <View
                    style={styles.legend}
                    accessible
                    accessibilityLabel={[
                      t('fromContacts.rowSays', { name: named, index: index + 1, count }),
                      ...(fix ? [t('fromContacts.rowToFix', { problems: errors.join(' ') })] : []),
                      ...(own.listed ? [t('fromContacts.stillAdded', { name: named })] : []),
                    ].join(' ')}
                    testID={`guests.review.${index}.legend`}
                  >
                    <Text size={13} weight="semibold" style={[styles.secondary, styles.figures]}>
                      {t('fromContacts.ofPicked', { index: index + 1, count })}
                    </Text>
                    <Pills fix={fix} listed={own.listed} />
                  </View>
                  <View style={styles.grow} />
                  <TextAction
                    label={t('guestList.remove')}
                    plain
                    onPress={() => remove(row.key)}
                    accessibilityLabel={t('fromContacts.removeRow', { name: named })}
                    testID={`guests.review.${index}.remove`}
                  />
                </View>
                <Field label={t('account.fullName')} error={nameError} errorAttempt={errorAttempt}>
                  <TextField
                    ref={(node) => {
                      if (node == null) names.current.delete(row.key);
                      else names.current.set(row.key, node);
                    }}
                    accessibilityLabel={t('account.fullName')}
                    value={row.name}
                    onChangeText={(name) => change(row.key, { name })}
                    wrong={own.name != null}
                    submitting={adding}
                    grows
                    testID={`guests.review.${index}.name`}
                  />
                </Field>
                <PhoneEntry
                  label={t('guestList.mobileNumber')}
                  pill={t('eventForm.optional')}
                  help={
                    saved != null && !own.number ? t('fromContacts.savedAs', { number: saved }) : ''
                  }
                  country={row.country}
                  number={row.number}
                  error={numberError}
                  errorAttempt={errorAttempt}
                  submitting={adding}
                  ref={(node: TextInputInstance | null) => {
                    if (node == null) numbers.current.delete(row.key);
                    else numbers.current.set(row.key, node);
                  }}
                  onCountry={(country) => change(row.key, { country })}
                  onNumber={(number) => change(row.key, { number })}
                  onSubmit={() => blurOnPurpose(numbers.current.get(row.key))}
                  testID={`guests.review.${index}.phone`}
                />
                {row.numbers.length > 1 && (
                  <View>
                    <Text size={13.5} weight="medium" style={[styles.secondary, styles.figures]}>
                      {t(pasted ? 'pastedGuests.numberOf' : 'fromContacts.numberOf', {
                        label: numberAtRow == null ? '' : numberLabel(numberAtRow, row.numberAt),
                        index: row.numberAt + 1,
                        count: row.numbers.length,
                      })}
                    </Text>
                    <TextAction
                      label={t('fromContacts.chooseAnother')}
                      onPress={() => setChoosing(row.key)}
                      testID={`guests.review.${index}.choose`}
                    />
                  </View>
                )}
                {own.number && (
                  <TextAction
                    label={t('fromContacts.clearNumber')}
                    onPress={() => change(row.key, { number: '' })}
                    testID={`guests.review.${index}.clear`}
                  />
                )}
                <Field
                  label={t('guestList.emailAddress')}
                  pill={t('eventForm.optional')}
                  error={emailError}
                  errorAttempt={errorAttempt}
                >
                  <TextField
                    ref={(node) => {
                      if (node == null) emails.current.delete(row.key);
                      else emails.current.set(row.key, node);
                    }}
                    accessibilityLabel={t('guestList.emailAddress')}
                    value={row.email}
                    onChangeText={(email) => change(row.key, { email })}
                    wrong={own.email}
                    submitting={adding}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    testID={`guests.review.${index}.email`}
                  />
                </Field>
                {own.email && (
                  <TextAction
                    label={t('fromContacts.clearEmail')}
                    onPress={() => change(row.key, { email: '' })}
                    testID={`guests.review.${index}.clearEmail`}
                  />
                )}
                {own.listed && (
                  <Text size={13.5} weight="medium" style={[styles.attention, styles.small]}>
                    {t('fromContacts.stillAdded', { name: named })}
                  </Text>
                )}
                <Stepper
                  count={row.places}
                  onChange={(places) => change(row.key, { places })}
                  name={named}
                />
              </View>
            );
          })}
        </>
      )}
    </PinnedScreen>
  );
}

function summaryOf(
  t: ReturnType<typeof useTranslation>['t'],
  problems: { fix: number; listed: number },
): string {
  return [
    problems.fix > 0 ? t('fromContacts.toFixCount', { count: problems.fix }) : null,
    problems.listed > 0 ? t('fromContacts.listedCount', { count: problems.listed }) : null,
  ]
    .filter((one) => one != null)
    .join(' · ');
}

function RoomLeft({ room }: { room: number }) {
  const { t } = useTranslation();
  const words = t('fromContacts.roomFor', { count: room });
  useReadOut(words);

  return (
    <Text size={15} weight="semibold" style={styles.figures} testID="guests.review.room">
      {words}
    </Text>
  );
}

function Refused({
  line,
  limit,
  liftLine,
  way,
}: {
  line: string;
  limit: ReturnType<typeof peopleLimitWords>;
  liftLine: string | null;
  way: ReactNode;
}) {
  const { t } = useTranslation();
  useReadOut(limit.raised == null ? line : `${line} ${limit.title}. ${limit.raised}`);

  return (
    <View style={styles.tight} accessibilityRole="alert">
      <Text size={16} weight="semibold" style={styles.lines}>
        {line}
      </Text>
      {limit.raised != null && <ContactsRaisedDetails title={limit.title} line={limit.raised} />}
      <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
        {limit.figure}
      </Text>
      <DoneLine text={t('fromContacts.listKept')} size={14.5} />
      <AmberLine ink text={`· ${t('fromContacts.removeRows')}`} />
      <AmberLine ink text={`· ${t('fromContacts.removeOnWeb')}`} />
      {liftLine != null && <AmberLine ink text={liftLine} />}
      {way}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  white: { color: tokens.colorInkOnDark },
  broken: { color: tokens.colorBroken },
  attention: { color: tokens.colorAttentionText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  lines: { lineHeight: 15 * 1.45 },
  small: { lineHeight: 13.5 * 1.4 },
  tight: { gap: 6 },
  body: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  footParts: { gap: 8 },
  check: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: tokens.colorAccent, borderColor: tokens.colorAccent },
  stepper: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minus: { width: 14, height: 2.4, borderRadius: 1.2 },
  stepCount: { minWidth: 24, textAlign: 'center' },
  pill: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    borderRadius: 12,
  },
  pillFix: { backgroundColor: tokens.colorBrokenTint },
  pillListed: { backgroundColor: tokens.colorAttentionTint },
  card: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  cardFix: { borderWidth: 1.5, borderColor: tokens.colorBroken },
  legend: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  cardTop: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  summary: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  busy: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 26,
    backgroundColor: tokens.colorAccent,
    opacity: 0.8,
  },
  removed: { paddingTop: 140, gap: 14, alignItems: 'flex-start' },
  numberRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
