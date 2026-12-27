import { ApiError, type CheckIn, type OrganisationEvent } from '@soirely/api-client';
import {
  type DoorRow,
  REPLY_KEY,
  countLine,
  doorRows,
  listedAs,
  walkInProblem,
} from '@soirely/domain';
import { useIsFocused } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { currentLocale } from '../i18n/index.ts';
import { fieldRefusal, type FieldRefusal } from '../kit/fieldRefusal.ts';
import { beforeOpenTags, clockOf } from '../kit/checkIn.ts';
import {
  DOOR_POLL_MS,
  doorAccessRefused,
  doorSignInRequired,
  followDoor,
} from '../kit/doorRead.ts';
import { refusedAsErased } from '../kit/doorScan.ts';
import { forgetList, keepList, keptWaiting, retireDoor } from '../kit/doorStore.ts';
import { syncDoor } from '../kit/doorSync.ts';
import { tapsOut } from '../kit/doorTaps.ts';
import { sidebarCardOf } from '../kit/eventTop.ts';
import { cardTags } from '../kit/eventsList.ts';
import { arrivedUnder } from '../kit/doorRow.ts';
import { markOf } from '../kit/guestRows.ts';
import { useServerNow } from '../kit/serverNow.ts';
import type { LayoutKind } from '../layout/classify.ts';
import { useSignedIn } from '../signedIn.ts';
import { wordsIn } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { AlertLine } from './AlertLine.tsx';
import { Amber, AmberChoices } from './Amber.tsx';
import { usePhaseOf } from './Events.tsx';
import { SearchField } from './EventsSearch.tsx';
import { Field, TextField, focusChecked } from './Field.tsx';
import { SheetBody, SheetLayer } from './FormLayers.tsx';
import { GuestsCard } from './GuestsCard.tsx';
import { useReadOut } from './ReadOut.tsx';
import { RefusedArrivals, useRefusedArrivals } from './RefusedArrivals.tsx';
import { DoorGlyph, MarkSlot } from './ReplyMark.tsx';
import { Pill } from './SettingsParts.tsx';
import { Sheet } from './Sheet.tsx';
import { PageToast, Row, RowList, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';
import { MeasuredWords } from './Title.tsx';
import { useSystemBack } from './useSystemBack.ts';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; checkIn: CheckIn };

/** A walk-in being added: the name, whether it was checked, the one on the list with the same name, and a refusal. */
interface WalkIn {
  name: string;
  checked: boolean;
  errorAttempt?: FieldRefusal<undefined>;
  same: { id: string; name: string } | null;
  busy: boolean;
  failed: boolean;
}

/** Only the door's signal reaches the device: it says the list changed, and the list is read again through the API, which refuses an ended grant (sc-1454). */
function useDoor(
  eventId: string,
  accountId: string | null,
  inFront: boolean,
  onUnavailable: () => void,
) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const following = useRef<ReturnType<typeof followDoor> | null>(null);
  const hasList = useRef(false);
  const accepts = useCallback(() => following.current != null, []);

  const shown = useCallback((checkIn: CheckIn) => {
    hasList.current = true;
    setLoad({ kind: 'loaded', checkIn });
  }, []);

  useEffect(() => {
    if (accountId == null) return;
    let current = true;
    const door = followDoor(eventId, {
      hasList: () => hasList.current,
      shown,
      failed: (error) => {
        const unavailable = doorAccessRefused(error);
        if (unavailable || doorSignInRequired(error)) {
          following.current = null;
          hasList.current = false;
          setLoad({ kind: 'loading' });
          if (unavailable)
            void retireDoor(accountId, eventId).then(() => {
              if (current) onUnavailable();
            });
          else void forgetList(eventId);
        } else {
          setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' }));
        }
        return null;
      },
    });
    following.current = door;
    void door.read();

    return () => {
      current = false;
      following.current = null;
      door.stop();
    };
  }, [accountId, eventId, onUnavailable, shown]);

  const front = useRef(inFront);
  useEffect(() => {
    front.current = inFront;
  }, [inFront]);

  const [behind, setBehind] = useState(false);
  useEffect(() => {
    if (accountId == null || !inFront || load.kind !== 'loaded') return;
    void syncDoor({
      accountId,
      eventId,
      waiting: async () => {
        const out = tapsOut(accountId, eventId);
        return (await keptWaiting(accountId, eventId)).filter((one) => !out.has(one.guestId));
      },
      accepts: () => front.current && following.current != null,
      afterFailedWrite: async (error) =>
        (await following.current?.afterFailedWrite(error)) ?? 'closed',
    }).then(async ({ sent, erased }) => {
      if (sent.length > 0) {
        const fresh = await following.current?.read();
        // The scanner opens offline on the kept list, which still names them.
        if (erased && fresh != null)
          void keepList(eventId, { checkIn: fresh, savedAt: new Date().toISOString() });
      }
      const still = await keptWaiting(accountId, eventId);
      if (following.current != null) setBehind(still.length > 0);
    });
  }, [accountId, eventId, inFront, load]);

  useEffect(() => {
    if (!behind || !inFront) return;
    const again = setInterval(() => void following.current?.read(), DOOR_POLL_MS);

    return () => clearInterval(again);
  }, [behind, inFront]);

  return {
    load,
    read: () => void following.current?.read(),
    accepts,
    closedAfter: async (error: unknown) =>
      ((await following.current?.afterFailedWrite(error)) ?? 'closed') === 'closed',
    shown,
  };
}

/** Check-in (sc-1454): its card with the count, Search by name, everyone A to Z with Arrived, and a walk-in for anyone not on the list; all of it scrolls as one, as the demo's does. */
export function CheckInView({
  eventId,
  kind,
  nav,
  top,
  onEvent,
  onUnavailable,
  onScan,
  searchAsk = null,
}: {
  eventId: string;
  kind: LayoutKind;
  /** Above the scroll on a phone: the compact bar with Back to Guests and the title. */
  nav: ReactNode;
  /** At the head of the scroll on a tablet: the page's title, which scrolls away with it. */
  top: ReactNode;
  onEvent: (event: OrganisationEvent) => void;
  onUnavailable: () => void;
  /** Scan a code: the card's one step while the door is open (sc-1301). */
  onScan: () => void;
  /** Search by name from the scanner: each new ask focuses the search again. */
  searchAsk?: string | null;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { account } = useSignedIn();
  const focused = useIsFocused();
  const door = useDoor(eventId, account?.id ?? null, focused, onUnavailable);
  const { accepts } = door;
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const now = useServerNow();
  const phase = usePhaseOf(event, now);
  const [typed, setTyped] = useState('');
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<string | null>(null);
  const [walkIn, setWalkIn] = useState<WalkIn | null>(null);
  const [rowWidths, setRowWidths] = useState({ guest: 0, companion: 0 });
  const [buttonWidth, setButtonWidth] = useState(0);
  const [wordWidths, setWordWidths] = useState<Readonly<Record<string, number>>>({});
  const search = useRef<TextInputInstance>(null);
  const opener = useRef<ViewInstance>(null);
  const loaded = door.load.kind === 'loaded';
  const refused = useRefusedArrivals(account?.id ?? null, eventId, focused && loaded);
  useSystemBack(kind === 'tabletLandscape' && walkIn != null, () => setWalkIn(null));

  useEffect(() => {
    if (searchAsk == null || !loaded) return;
    const wait = setTimeout(() => focusChecked(search), tokens.motionBase);

    return () => clearTimeout(wait);
  }, [searchAsk, loaded]);

  useEffect(() => {
    let current = true;
    void api.event(eventId).then(
      (one) => {
        if (!current || !accepts()) return;
        setEvent(one);
        onEvent(one);
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, onEvent, accepts]);

  const failedOn = (id: string, on: boolean) =>
    setFailed((was) => {
      const next = new Set(was);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const arrive = (row: { id: string; name: string }) => {
    failedOn(row.id, false);
    api.arrive(eventId, row.id).then(
      (checkIn) => {
        if (!door.accepts()) return;
        door.shown(checkIn);
        setSaid(t('checkIn.arrivedName', { name: row.name }));
      },
      async (error: unknown) => {
        if (await door.closedAfter(error)) return;
        failedOn(row.id, true);
        if (refusedAsErased(error)) door.read();
        else setSaid(t('checkIn.notRecorded'));
      },
    );
  };

  const undo = (row: DoorRow) => {
    api.undoArrival(eventId, row.id).then(
      (checkIn) => {
        if (!door.accepts()) return;
        door.shown(checkIn);
        setSaid(t('checkIn.undone'));
      },
      async (error: unknown) => {
        if (await door.closedAfter(error)) return;
        if (refusedAsErased(error)) door.read();
        else setSaid(t('checkIn.notRecorded'));
      },
    );
  };

  const add = (form: WalkIn, allowDuplicate: boolean) => {
    const name = form.name.trim();
    setWalkIn({ ...form, busy: true, failed: false });
    api.addWalkIn(eventId, name, allowDuplicate).then(
      ({ checkIn }) => {
        if (!door.accepts()) return;
        door.shown(checkIn);
        setWalkIn(null);
        setTyped(name);
        setSaid(t('checkIn.arrivedName', { name }));
      },
      async (error: unknown) => {
        if (await door.closedAfter(error)) return;
        if (error instanceof ApiError && error.is('guest_already_listed')) {
          const listed = (error.problem as { guest?: { id?: unknown; fullName?: unknown } }).guest;
          if (typeof listed?.id === 'string') {
            const same = {
              id: listed.id,
              name: typeof listed.fullName === 'string' ? listed.fullName : name,
            };
            setWalkIn({ ...form, busy: false, same });
            return;
          }
        }
        setWalkIn({ ...form, busy: false, failed: true });
      },
    );
  };

  if (door.load.kind === 'failed')
    return (
      <View style={styles.page}>
        {nav}
        {top}
        <View style={styles.pad}>
          <AlertLine text={t('checkIn.failed')} />
          <Pill
            label={t('checkIn.tryAgain')}
            kind="secondary"
            full={false}
            onPress={door.read}
            testID="checkIn.retry"
          />
        </View>
      </View>
    );

  if (door.load.kind === 'loading')
    return (
      <View style={styles.page}>
        {nav}
        {top}
      </View>
    );

  const { checkIn } = door.load;
  const open = checkIn.state === 'open';
  const opensAt = clockOf(checkIn.opensAt);
  const looking = typed.trim() !== '';
  const rows = doorRows(t, checkIn, typed, currentLocale());
  const empty = checkIn.guests.length === 0 && !looking;
  const shown = event == null ? null : sidebarCardOf(event, phase);
  const before = checkIn.state === 'before_open';
  const { attended, expected } = checkIn.count;
  const card = (
    <GuestsCard
      kind={kind}
      event={shown}
      tags={shown == null ? [] : before ? beforeOpenTags(shown, now, t) : cardTags(shown, now, t)}
      says={before ? t('checkIn.opensAt', { time: opensAt }) : countLine(t, checkIn.count)}
      arrived={!before && attended > 0 && expected > 0 ? { attended, expected } : null}
      line={
        before
          ? t('checkIn.searchWorksNow', { time: opensAt })
          : checkIn.state === 'ended'
            ? t('checkIn.ended')
            : checkIn.guests.length === 0
              ? t('checkIn.openedAtAlone', { time: opensAt })
              : t('checkIn.openedAt', { time: opensAt })
      }
      step={
        open ? { label: t('checkIn.scan.title'), onPress: onScan, testID: 'checkIn.scan' } : null
      }
    />
  );
  const startWalkIn = (name: string) =>
    setWalkIn({ name, checked: false, same: null, busy: false, failed: false });

  const header = (
    <>
      {top}
      <RefusedArrivals {...refused} />
      {looking && kind === 'phone' ? null : card}
      <View style={styles.searchRow}>
        <SearchField
          typed={typed}
          off={false}
          width={null}
          onTyped={setTyped}
          onSearch={() => undefined}
          onClear={() => setTyped('')}
          label={t('checkIn.searchByName')}
          testID="checkIn.search"
          ref={search}
        />
      </View>
      {looking && rows.length > 0 && <Matches count={rows.length} />}
    </>
  );

  const list = empty ? (
    <View style={styles.tight} testID="checkIn.empty">
      <Text size={18} weight="bold" accessibilityRole="header">
        {t('checkIn.nobodyYet')}
      </Text>
      {open && (
        <Text size={15} weight="medium" style={styles.secondary}>
          {t('checkIn.nobodyYetLine')}
        </Text>
      )}
    </View>
  ) : looking && rows.length === 0 ? (
    <View style={styles.noOne}>
      <NoOne typed={typed.trim()} />
      {open && (
        <Pill
          ref={opener}
          label={t('checkIn.addWalkIn')}
          onPress={() => startWalkIn(typed.trim())}
          testID="checkIn.walkIn"
        />
      )}
    </View>
  ) : (
    <>
      <MeasuredWords
        words={wordsIn(rows.map((row) => row.name))}
        size={16}
        weight="semibold"
        onWidth={(word, drawn) =>
          setWordWidths((was) => (was[word] === drawn ? was : { ...was, [word]: drawn }))
        }
      />
      <RowList
        items={rows.map((row) => {
          const side = row.companion ? 'companion' : 'guest';
          const acts = open && !row.erased;

          return {
            key: row.id,
            inset: row.companion ? 80 : 40,
            row: (
              <DoorLine
                row={row}
                acts={acts}
                big={kind === 'phone'}
                failed={failed.has(row.id) && !row.erased}
                under={
                  row.arrival == null &&
                  acts &&
                  arrivedUnder({
                    row: rowWidths[side],
                    button: buttonWidth,
                    widest: Math.max(0, ...wordsIn([row.name]).map((one) => wordWidths[one] ?? 0)),
                  })
                }
                onRowWidth={(drawn) =>
                  setRowWidths((was) => (was[side] === drawn ? was : { ...was, [side]: drawn }))
                }
                onButtonWidth={setButtonWidth}
                onArrive={() => arrive(row)}
                onUndo={() => undo(row)}
              />
            ),
          };
        })}
      />
    </>
  );

  const gone = new Set(
    doorRows(t, checkIn, '', currentLocale()).flatMap((row) => (row.erased ? [row.id] : [])),
  );
  const form =
    walkIn == null ? null : (
      <WalkInForm
        form={walkIn.same != null && gone.has(walkIn.same.id) ? { ...walkIn, same: null } : walkIn}
        onChange={setWalkIn}
        onAdd={(allowDuplicate) => {
          const problem = walkInProblem(walkIn.name);
          if (problem != null) {
            setWalkIn({ ...walkIn, checked: true, errorAttempt: fieldRefusal(undefined) });
            return;
          }
          const listed = allowDuplicate ? null : listedAs(t, checkIn, walkIn.name, currentLocale());
          if (listed != null) {
            setWalkIn({ ...walkIn, checked: true, same: { id: listed.id, name: listed.name } });
            return;
          }
          add({ ...walkIn, checked: true }, allowDuplicate);
        }}
        onArrive={(same) => {
          setWalkIn(null);
          arrive(same);
        }}
      />
    );
  const told =
    said == null ? null : (
      <PageToast
        words={said}
        onClose={() => setSaid(null)}
        bottom={Math.max(insets.bottom, tokens.spaceLg)}
      />
    );
  const closeWalkIn = () => setWalkIn(null);
  const walkInBody = (
    <SheetBody
      title={t('checkIn.addWalkIn')}
      close={t('checkIn.close')}
      onClose={closeWalkIn}
      closeTestID="checkIn.walkIn.close"
    >
      {form}
    </SheetBody>
  );
  const scroll = (
    <ScrollView
      style={styles.grow}
      contentContainerStyle={[
        LIST_EDGES[kind],
        kind === 'phone' && { paddingBottom: insets.bottom + 120 },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {header}
      {list}
    </ScrollView>
  );

  if (kind === 'tabletLandscape')
    return (
      <View style={styles.panes}>
        <View style={[styles.doorPane, walkIn != null && styles.doorPaneNarrow]}>{scroll}</View>
        {walkIn != null && (
          <ScrollView
            style={styles.grow}
            contentContainerStyle={styles.side}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.sideHead}>
              <Text size={22} weight="bold" accessibilityRole="header" style={styles.grow}>
                {t('checkIn.addWalkIn')}
              </Text>
              <TextAction
                label={t('checkIn.close')}
                onPress={closeWalkIn}
                testID="checkIn.walkIn.close"
              />
            </View>
            {form}
          </ScrollView>
        )}
        {told}
      </View>
    );

  return (
    <View style={styles.page}>
      {nav}
      {scroll}
      {kind === 'phone' ? (
        <Sheet
          open={walkIn != null}
          onClose={closeWalkIn}
          opener={opener}
          scrimLabel={t('checkIn.close')}
          testID="checkIn.walkIn.sheet"
        >
          {walkInBody}
        </Sheet>
      ) : (
        walkIn != null && (
          <SheetLayer onClose={closeWalkIn} label={t('checkIn.close')}>
            {walkInBody}
          </SheetLayer>
        )
      )}
      {told}
    </View>
  );
}

function DoorLine({
  row,
  acts,
  big,
  failed,
  under,
  onRowWidth,
  onButtonWidth,
  onArrive,
  onUndo,
}: {
  row: DoorRow;
  /** Whether Arrived and Undo arrival show: never on an erased guest's row (sc-213108). */
  acts: boolean;
  big: boolean;
  failed: boolean;
  /** Arrived under the name's lines, because the name's widest word has no room beside it (sc-96359). */
  under: boolean;
  onRowWidth: (width: number) => void;
  onButtonWidth: (width: number) => void;
  onArrive: () => void;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  const word = t(REPLY_KEY[row.reply]);
  const arrival = row.arrival;
  const line =
    arrival == null
      ? word
      : `${word} · ${
          arrival.by == null
            ? t('checkIn.arrivedAt', { time: clockOf(arrival.at) })
            : t('checkIn.arrivedAtBy', { time: clockOf(arrival.at), name: arrival.by })
        }`;
  const arrivedButton = (
    <ArrivedButton
      name={row.name}
      big={big}
      under={under}
      onWidth={onButtonWidth}
      onPress={onArrive}
      id={row.id}
    />
  );
  const trail = !acts ? null : arrival != null ? (
    <TextAction
      label={t('checkIn.undo')}
      plain
      onPress={onUndo}
      accessibilityLabel={t('checkIn.undoFor', { name: row.name })}
      testID={`checkIn.undo.${row.id}`}
    />
  ) : under ? null : (
    arrivedButton
  );

  return (
    <View style={row.companion && styles.indent}>
      <View onLayout={(event) => onRowWidth(event.nativeEvent.layout.width)}>
        <Row
          title={row.name}
          line={row.seat == null ? line : undefined}
          below={
            row.seat == null ? (
              under ? (
                arrivedButton
              ) : undefined
            ) : (
              <>
                <Text
                  size={14}
                  weight="semibold"
                  accessible={false}
                  style={styles.seat}
                  testID={`checkIn.seat.${row.id}`}
                >
                  {row.seat}
                </Text>
                <Text size={14} weight="medium" accessible={false} style={styles.below}>
                  {line}
                </Text>
                {under && arrivedButton}
              </>
            )
          }
          lead={
            <MarkSlot
              kind={
                arrival != null
                  ? row.reply === 'walkIn'
                    ? 'walkin'
                    : 'arrived'
                  : markOf(row.reply)
              }
            />
          }
          trail={trail}
          pad={10}
          accessibilityLabel={[row.name, row.seat, line].filter((one) => one != null).join('. ')}
          testID={`checkIn.row.${row.id}`}
        />
      </View>
      {failed && (
        <View style={styles.failedAt}>
          <AlertLine text={t('checkIn.notRecorded')} small />
        </View>
      )}
    </View>
  );
}

export function ArrivedButton({
  name,
  id,
  big,
  under = false,
  onWidth,
  onPress,
}: {
  name: string;
  id: string;
  big: boolean;
  under?: boolean;
  onWidth?: (width: number) => void;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const height = big ? 52 : tokens.sizeHit;

  return (
    <Pressable
      onPress={onPress}
      onLayout={onWidth && ((event) => onWidth(event.nativeEvent.layout.width))}
      style={({ pressed }) => [
        styles.arrived,
        { minHeight: height, borderRadius: height / 2 },
        under && styles.arrivedUnder,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={t('checkIn.arrivedFor', { name })}
      testID={`checkIn.arrive.${id}`}
    >
      <DoorGlyph side={18} ink={tokens.colorAccentText} />
      <Text size={16} weight="semibold" accessible={false} style={styles.accent}>
        {t('checkIn.arrived')}
      </Text>
    </Pressable>
  );
}

function Matches({ count }: { count: number }) {
  const { t } = useTranslation();
  const words = t('checkIn.matches', { count });
  useReadOut(words);

  return (
    <Text size={14.5} weight="semibold" style={[styles.secondary, styles.figures]}>
      {words}
    </Text>
  );
}

function NoOne({ typed }: { typed: string }) {
  const { t } = useTranslation();
  const words = t('checkIn.noOne', { typed });
  useReadOut(words);

  return (
    <Text size={16} weight="semibold">
      {words}
    </Text>
  );
}

/** Add walk-in: one field, the typed name in it; a name already on the list offers to mark them arrived or add someone new, and nothing is created until one is pressed. */
function WalkInForm({
  form,
  onChange,
  onAdd,
  onArrive,
}: {
  form: WalkIn;
  onChange: (form: WalkIn) => void;
  onAdd: (allowDuplicate: boolean) => void;
  onArrive: (same: { id: string; name: string }) => void;
}) {
  const { t } = useTranslation();
  const field = useRef<TextInputInstance>(null);
  const problem = form.checked ? walkInProblem(form.name) : null;

  useEffect(() => {
    if (problem != null) focusChecked(field);
  }, [problem, form.checked]);

  return (
    <View style={styles.form}>
      <Field
        label={t('checkIn.fullName')}
        errorAttempt={form.errorAttempt}
        error={
          problem === 'blank'
            ? t('checkIn.nameBlank')
            : problem === 'long'
              ? t('checkIn.nameLong')
              : null
        }
      >
        <TextField
          ref={field}
          value={form.name}
          wrong={problem != null}
          autoFocus
          autoCapitalize="words"
          autoCorrect={false}
          spellCheck={false}
          onChangeText={(name) => onChange({ ...form, name, same: null, failed: false })}
          onSubmitEditing={() => onAdd(false)}
          accessibilityLabel={t('checkIn.fullName')}
          testID="checkIn.walkIn.name"
        />
      </Field>
      {form.failed && <AlertLine text={t('checkIn.notRecorded')} />}
      {form.same != null ? (
        <Same same={form.same} onArrive={onArrive} onAdd={() => onAdd(true)} />
      ) : (
        <Pill
          label={t('checkIn.addAndArrive')}
          busy={form.busy}
          onPress={() => onAdd(false)}
          testID="checkIn.walkIn.add"
        />
      )}
    </View>
  );
}

function Same({
  same,
  onArrive,
  onAdd,
}: {
  same: { id: string; name: string };
  onArrive: (same: { id: string; name: string }) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Amber title={t('checkIn.alreadyListed', { name: same.name })} testID="checkIn.walkIn.same">
      <AmberChoices
        first={{
          label: t('checkIn.markThemArrived'),
          onPress: () => onArrive(same),
          testID: 'checkIn.walkIn.arrive',
        }}
        second={{
          label: t('checkIn.addSomeoneNew'),
          onPress: onAdd,
          testID: 'checkIn.walkIn.new',
        }}
      />
    </Amber>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: tokens.colorCard },
  pad: { gap: tokens.spaceLg, padding: tokens.spaceLg },
  searchRow: { flexDirection: 'row', alignItems: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
  secondary: { color: tokens.colorInkSecondary },
  seat: { lineHeight: 14 * 1.4 },
  below: { color: tokens.colorInkSecondary, lineHeight: 14 * 1.4 },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  tight: { gap: 10, alignItems: 'flex-start' },
  noOne: { gap: 14 },
  indent: { paddingLeft: 40 },
  failedAt: { paddingLeft: 40, paddingBottom: tokens.spaceSm },
  arrived: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    backgroundColor: tokens.colorAccentTint,
  },
  arrivedUnder: { alignSelf: 'flex-start', marginTop: tokens.spaceSm },
  panes: { flex: 1, flexDirection: 'row', backgroundColor: tokens.colorCard },
  doorPane: { flex: 1, borderRightWidth: 1, borderRightColor: tokens.colorBorder },
  doorPaneNarrow: { flex: 0, width: 520 },
  side: { gap: 14, paddingTop: 22, paddingHorizontal: 32 },
  sideHead: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  form: { gap: 14 },
});

/** The scroll's edges as the demo's `door` draws them on each layout. */
const LIST_EDGES = StyleSheet.create({
  phone: { gap: 14, paddingTop: 16, paddingHorizontal: tokens.spaceXxl },
  tabletPortrait: {
    gap: 18,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.space5xl,
    paddingBottom: tokens.space6xl * 2,
  },
  tabletLandscape: {
    gap: 14,
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: tokens.space6xl * 2,
  },
});
