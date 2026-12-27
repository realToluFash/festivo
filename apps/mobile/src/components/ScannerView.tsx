import { ApiError, type CheckIn, type OrganisationEvent } from '@soirely/api-client';
import { countLine } from '@soirely/domain';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { Stack } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { api } from '../api.ts';
import { currentLocale } from '../i18n/index.ts';
import { clockOf } from '../kit/checkIn.ts';
import {
  DOOR_POLL_MS,
  doorAccessRefused,
  doorSignInRequired,
  followDoor,
  listForScan,
} from '../kit/doorRead.ts';
import {
  type ScanRead,
  type WaitingArrival,
  isCheckInCode,
  passesLater,
  refusedAsErased,
  rescanned,
  scanned,
  unwait,
  waitFor,
  withWaiting,
  zonedStamp,
} from '../kit/doorScan.ts';
import {
  forgetList,
  keepList,
  keepWaiting,
  keptList,
  keptWaiting,
  retireDoor,
  settleWaiting,
} from '../kit/doorStore.ts';
import { syncDoor } from '../kit/doorSync.ts';
import { tapsOut } from '../kit/doorTaps.ts';
import { sidebarCardOf } from '../kit/eventTop.ts';
import { breakableName } from '../kit/nameBreaks.ts';
import { cardTags } from '../kit/eventsList.ts';
import { type Person, peopleOf, saidOf } from '../kit/scanPeople.ts';
import {
  CAMERA_TOP,
  FINDER_GAP,
  HINT,
  UPRIGHT_FINDER,
  UPRIGHT_HEAD_TOP,
  phoneWarningMost,
  stackedFinder,
  uprightHeadMost,
} from '../kit/scanLayout.ts';
import { useServerNow } from '../kit/serverNow.ts';
import type { LayoutKind } from '../layout/classify.ts';
import { useAccessibilitySizes } from '../layout/useLayout.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { ArrivedButton } from './CheckInView.tsx';
import { UnsyncedWarning, refusalSaid, useDoorWayOn } from './DoorUnavailable.tsx';
import { usePhaseOf } from './Events.tsx';
import { Glass } from './Glass.tsx';
import { Glyph } from './Glyph.tsx';
import { GuestsCard } from './GuestsCard.tsx';
import { useReadOut } from './ReadOut.tsx';
import { RefusedArrivals, useRefusedArrivals } from './RefusedArrivals.tsx';
import { DoorGlyph, MarkSlot } from './ReplyMark.tsx';
import { Pill } from './SettingsParts.tsx';
import { RowList, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';
import { useCoverStatusBar } from './Welcome.tsx';
import { useShownTitle } from './useShownTitle.ts';

const SIDE_PANEL = 420;
const UP_PANEL = 540;

type Shown = { kind: 'guest'; guestId: string; twice: boolean } | { kind: 'notOnList' };

/** The door's list on this device (sc-1301): kept for offline, read again and the waiting arrivals sent whenever the connection answers. */
function useDoorList(eventId: string, accountId: string | null, by: string | null) {
  const [list, setList] = useState<CheckIn | null>(null);
  const [restored, setRestored] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [offlineSince, setOfflineSince] = useState<Date | null>(null);
  const [waiting, setWaiting] = useState<WaitingArrival[]>([]);
  const waitingNow = useRef<WaitingArrival[]>([]);
  const settled = useRef(new Set<WaitingArrival>());
  const restoredWaiting = useRef<readonly WaitingArrival[]>([]);
  const unanswered = useRef(new Set<WaitingArrival>());
  const listNow = useRef<CheckIn | null>(null);
  const live = useRef(true);
  const refused = useRef(false);
  const sendingWaiting = useRef(false);
  const following = useRef<ReturnType<typeof followDoor> | null>(null);
  const accepts = useCallback(() => live.current && !refused.current, []);

  const keepUnsettled = useCallback(async () => {
    if (accountId == null || refused.current) return;
    const waitingStill = waitingNow.current.filter((one) => !settled.current.has(one));
    await keepWaiting(accountId, eventId, [...unanswered.current].reduce(waitFor, waitingStill));
  }, [accountId, eventId]);

  const changeWaiting = useCallback(
    (change: (was: WaitingArrival[]) => WaitingArrival[]) => {
      if (accountId == null || refused.current) return;
      const next = change(waitingNow.current);
      waitingNow.current = next;
      setWaiting(next);
      void keepUnsettled();
    },
    [accountId, keepUnsettled],
  );

  const shown = useCallback(
    (checkIn: CheckIn, { keepOffline = false } = {}) => {
      if (!live.current || refused.current) return;
      listNow.current = checkIn;
      setList(checkIn);
      if (!keepOffline) setOfflineSince(null);
      void keepList(eventId, { checkIn, savedAt: new Date().toISOString() });
    },
    [eventId],
  );

  const lost = useCallback((error: unknown) => {
    if (!live.current || error instanceof ApiError) return;
    setOfflineSince((was) => was ?? new Date());
  }, []);

  const read = useCallback(async () => following.current?.read(), []);
  const verifyWrite = useCallback(
    (error: unknown) => following.current?.afterFailedWrite(error) ?? 'closed',
    [],
  );

  useEffect(() => {
    if (accountId == null) return;
    let current = true;
    live.current = true;
    const door = followDoor(eventId, {
      hasList: () => listNow.current != null,
      shown,
      failed: (error) => {
        const denied = doorAccessRefused(error);
        if (denied || doorSignInRequired(error)) {
          refused.current = true;
          following.current = null;
          listNow.current = null;
          setList(null);
          setOfflineSince(null);
          if (denied) {
            waitingNow.current = [];
            setWaiting([]);
            void retireDoor(accountId, eventId).then(() => {
              if (current) setUnavailable(true);
            });
          } else void forgetList(eventId);
          return null;
        }
        lost(error);
        return passesLater(error) ? undefined : null;
      },
    });
    following.current = door;
    void Promise.all([keptList(eventId), keptWaiting(accountId, eventId)]).then(([kept, held]) => {
      if (!current || refused.current) return;
      waitingNow.current = held;
      restoredWaiting.current = held;
      setWaiting(held);
      if (listNow.current == null && kept != null) {
        listNow.current = kept.checkIn;
        setList(kept.checkIn);
      }
      setRestored(true);
      void door.read();
    });

    return () => {
      current = false;
      live.current = false;
      following.current = null;
      door.stop();
    };
  }, [accountId, eventId, lost, shown]);

  const behind = !unavailable && (offlineSince != null || waiting.length > 0);
  useEffect(() => {
    if (!behind) return;
    const again = setInterval(() => void read(), DOOR_POLL_MS);

    return () => clearInterval(again);
  }, [behind, read]);

  useEffect(() => {
    if (
      accountId == null ||
      !restored ||
      list == null ||
      offlineSince != null ||
      sendingWaiting.current
    )
      return;
    if (waitingNow.current.length === 0) return;

    sendingWaiting.current = true;
    const waitingStill = async () => {
      // Check-in may have sent some of the restored ones since this screen read them.
      const kept = await keptWaiting(accountId, eventId);
      const sentElsewhere = new Set(
        restoredWaiting.current.filter(
          (one) => !kept.some((other) => other.guestId === one.guestId && other.at === one.at),
        ),
      );
      if (waitingNow.current.some((one) => sentElsewhere.has(one)))
        changeWaiting((was) => was.filter((one) => !sentElsewhere.has(one)));
      return waitingNow.current.filter((one) => !settled.current.has(one));
    };
    void syncDoor({
      accountId,
      eventId,
      waiting: waitingStill,
      accepts,
      afterFailedWrite: async (error) => verifyWrite(error),
      onAnswered: (one) => settled.current.add(one),
      onErased: (one) => {
        settled.current.add(one);
        changeWaiting((was) => was.filter((other) => other !== one));
        void read();
      },
    })
      .then(async ({ sent, checkIn }) => {
        if (!live.current || sent.length === 0) return;
        if ((await read()) === undefined && checkIn != null) shown(checkIn, { keepOffline: true });
        if (live.current) changeWaiting((was) => was.filter((one) => !sent.includes(one)));
      })
      .finally(() => {
        sendingWaiting.current = false;
      });
  }, [
    accountId,
    eventId,
    restored,
    list,
    offlineSince,
    accepts,
    verifyWrite,
    read,
    shown,
    changeWaiting,
  ]);

  const arrive = async (personId: string): Promise<'recorded' | 'refused'> => {
    if (accountId == null || list == null || !accepts()) return 'refused';
    const tap = { guestId: personId, at: zonedStamp(new Date(), list.timeZone), by };
    const keep = () => changeWaiting((was) => waitFor(was, tap));
    const answered = (one: WaitingArrival) => {
      unanswered.current.delete(one);
      void settleWaiting(accountId, eventId, one);
    };
    if (offlineSince != null) {
      keep();
      return 'recorded';
    }
    unanswered.current.add(tap);
    const out = tapsOut(accountId, eventId);
    out.add(personId);
    try {
      // Stored before it is sent: a refusal, or a force close, while it is out must still count it.
      await keepUnsettled();
      if (refused.current) return 'refused';
      const checkIn = await api.arrive(eventId, personId);
      for (const one of unanswered.current) if (one.guestId === personId) answered(one);
      if (accepts() && waitingNow.current.some((one) => one.guestId === personId))
        changeWaiting((was) => unwait(was, personId));
      shown(checkIn);
      return 'recorded';
    } catch (error) {
      const later = passesLater(error);
      const door = await verifyWrite(error);
      if (!later) {
        if (door === 'open' || !doorAccessRefused(error)) answered(tap);
        if (refusedAsErased(error)) void read();
        return 'refused';
      }
      if (door === 'closed') return 'refused';
      if (!unanswered.current.delete(tap)) return 'recorded';
      lost(error);
      keep();
      return 'recorded';
    } finally {
      out.delete(personId);
    }
  };

  const undo = async (personId: string): Promise<'undone' | 'refused'> => {
    if (!accepts()) return 'refused';
    if (waitingNow.current.some((one) => one.guestId === personId)) {
      changeWaiting((was) => unwait(was, personId));
      return 'undone';
    }
    try {
      shown(await api.undoArrival(eventId, personId));
      return 'undone';
    } catch (error) {
      if ((await verifyWrite(error)) !== 'closed') lost(error);
      return 'refused';
    }
  };

  return {
    checkIn: list == null ? null : withWaiting(list, waiting),
    restored,
    unavailable,
    accepts,
    offlineSince,
    waiting: waiting.length,
    scanList: () =>
      listForScan(
        () => (listNow.current == null ? null : withWaiting(listNow.current, waitingNow.current)),
        offlineSince != null,
        async () => {
          const fresh = await read();
          return fresh == null ? fresh : withWaiting(fresh, waitingNow.current);
        },
      ),
    arrive,
    undo,
  };
}

function NotListedMark() {
  return (
    <View
      style={styles.disc}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} stroke={tokens.colorInk} strokeWidth={2.3} />
        <Path
          d="m5.8 18.2 12.4-12.4"
          stroke={tokens.colorInk}
          strokeWidth={2.3}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

function WarningMark() {
  return (
    <View
      style={[styles.bigDisc, styles.amberDisc]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 3.5 2.8 19.5h18.4zM12 10v4.5M12 17.2v.01"
          stroke={tokens.colorAttentionText}
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

function Result({
  people,
  twice,
  undoable,
  big,
  onArrive,
  onUndo,
  onNext,
  onSearch,
}: {
  people: readonly Person[] | null;
  twice: boolean;
  undoable: ReadonlySet<string>;
  big: boolean;
  onArrive: (person: Person) => void;
  onUndo: (person: Person) => void;
  onNext: () => void;
  onSearch: () => void;
}) {
  const { t } = useTranslation();
  const buttonHeight = big ? tokens.sizeHitPhoneHero : 48;
  const next = (
    <Pill
      label={t('checkIn.scan.next')}
      kind="secondary"
      height={buttonHeight}
      onPress={onNext}
      testID="scan.next"
    />
  );

  if (people == null)
    return (
      <View style={styles.result} testID="scan.result.notOnList">
        <View style={styles.answer}>
          <NotListedMark />
          <Text
            size={17}
            weight="semibold"
            accessibilityRole="header"
            style={[styles.grow, styles.answerWords]}
          >
            {t('checkIn.scan.notOnList')}
          </Text>
        </View>
        <Pill
          label={t('checkIn.searchByName')}
          glyph="search"
          height={buttonHeight}
          onPress={onSearch}
          testID="scan.searchByName"
        />
        {next}
      </View>
    );

  const trailOf = (p: Person): ReactNode => {
    if (p.erased) return null;
    if (!p.arrived)
      return <ArrivedButton name={p.name} id={p.id} big={big} onPress={() => onArrive(p)} />;
    if (!undoable.has(p.id)) return null;
    return (
      <TextAction
        label={t('checkIn.undo')}
        plain
        onPress={() => onUndo(p)}
        accessibilityLabel={t('checkIn.undoFor', { name: p.name })}
        testID={`scan.undo.${p.id}`}
      />
    );
  };

  return (
    <View style={styles.result} testID="scan.result.guest">
      <RowList
        items={people.map((p) => ({
          key: p.id,
          inset: p.companion ? 80 : 40,
          row: p.companion ? (
            <View style={[styles.indent, styles.row]}>
              <MarkSlot kind={p.mark} side={22} />
              <View style={styles.grow}>
                <Text
                  size={16}
                  weight="semibold"
                  accessibilityLabel={p.name}
                  style={styles.compName}
                >
                  {breakableName(p.name)}
                </Text>
                {p.seat != null && (
                  <Text
                    size={14}
                    weight="semibold"
                    style={styles.seat}
                    testID={`scan.seat.${p.id}`}
                  >
                    {p.seat}
                  </Text>
                )}
                <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
                  {p.line}
                </Text>
              </View>
              {trailOf(p)}
            </View>
          ) : (
            <View style={styles.row}>
              <View style={styles.hostLead}>
                <MarkSlot kind={p.mark} side={24} />
              </View>
              <View style={styles.grow}>
                <Text
                  size={20}
                  weight="bold"
                  accessibilityRole="header"
                  accessibilityLabel={p.name}
                  style={styles.name}
                >
                  {breakableName(p.name)}
                </Text>
                {p.seat != null && (
                  <Text
                    size={15}
                    weight="semibold"
                    style={styles.seat}
                    testID={`scan.seat.${p.id}`}
                  >
                    {p.seat}
                  </Text>
                )}
                <Text size={15} weight="medium" style={[styles.secondary, styles.figures]}>
                  {p.line}
                </Text>
              </View>
              {trailOf(p)}
            </View>
          ),
        }))}
      />
      {twice && (
        <View style={styles.info}>
          <Glyph name="info" size={15} ink={tokens.colorInk} weight={2.1} />
          <Text size={15} weight="medium" style={[styles.grow, styles.body]}>
            {t('checkIn.scan.nothingNew')}
          </Text>
        </View>
      )}
      {next}
    </View>
  );
}

function Closed({
  cameraOff,
  big,
  onSearch,
}: {
  cameraOff: boolean;
  big: boolean;
  onSearch: () => void;
}) {
  const { t } = useTranslation();
  const buttonHeight = big ? tokens.sizeHitPhoneHero : 48;

  return (
    <View style={styles.result} testID={cameraOff ? 'scan.result.cameraOff' : 'scan.result.noList'}>
      {cameraOff ? (
        <View
          style={styles.bigDisc}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Glyph name="camera" size={22} ink={tokens.colorInk} weight={2.2} />
        </View>
      ) : (
        <WarningMark />
      )}
      <Text size={20} weight="bold" accessibilityRole="header" style={styles.head}>
        {cameraOff ? t('checkIn.scan.cameraOffTitle') : t('checkIn.scan.noListTitle')}
      </Text>
      <Text size={15} weight="medium" style={[styles.secondary, styles.body]}>
        {cameraOff ? t('checkIn.scan.cameraOffBody') : t('checkIn.scan.noListBody')}
      </Text>
      {cameraOff && (
        <>
          <Pill
            label={t('checkIn.scan.openSettings')}
            height={buttonHeight}
            onPress={() => void Linking.openSettings()}
            testID="scan.openSettings"
          />
          <Pill
            label={t('checkIn.searchByName')}
            kind="secondary"
            glyph="search"
            height={buttonHeight}
            onPress={onSearch}
            testID="scan.searchByName"
          />
        </>
      )}
    </View>
  );
}

export function ScanUnavailable({
  big,
  label,
  unsynced,
  onBack,
}: {
  big: boolean;
  label: string;
  unsynced: number;
  onBack: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.result} testID="scan.result.accessEnded">
      <View
        style={styles.bigDisc}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Glyph name="info" size={22} ink={tokens.colorInk} weight={2.2} />
      </View>
      <Text size={20} weight="bold" accessibilityRole="header" style={styles.head}>
        {t('eventsScreen.notFound')}
      </Text>
      <UnsyncedWarning count={unsynced} />
      <Pill
        label={label}
        kind="secondary"
        grows
        height={big ? tokens.sizeHitPhoneHero : 48}
        onPress={onBack}
        testID="scan.accessEnded.back"
      />
    </View>
  );
}

function OfflineStrip({ words, fits }: { words: string; fits: boolean }) {
  return (
    <View style={styles.strip} testID="scan.offline">
      <Glyph name="alert" size={17} ink={tokens.colorAttentionText} weight={2.3} />
      <Text
        size={14.5}
        weight="semibold"
        style={[fits ? styles.fits : styles.grow, styles.figures, styles.stripWords]}
      >
        {words}
      </Text>
    </View>
  );
}

function CountChip({ words, grows }: { words: string; grows: boolean }) {
  return (
    <View accessible accessibilityLabel={words} style={grows && styles.fits} testID="scan.count">
      <Glass height={36} grows={grows} style={styles.chip}>
        <DoorGlyph side={16} ink={tokens.colorInkOnDark} />
        <Text size={15} weight="semibold" accessible={false} style={[styles.white, styles.figures]}>
          {words}
        </Text>
      </Glass>
    </View>
  );
}

function Viewfinder({ side }: { side: number }) {
  return (
    <View style={[styles.finder, { width: side, height: side }]} pointerEvents="none">
      {(['tl', 'tr', 'br', 'bl'] as const).map((at) => (
        <View key={at} style={[styles.corner, CORNER[at]]} />
      ))}
    </View>
  );
}

function GlassBack({ onBack, grows }: { onBack: () => void; grows: boolean }) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={onBack}
      style={({ pressed }) => [styles.glassBack, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('frame.backTo', { place: t('checkIn.title') })}
      testID="scan.back"
    >
      <Glass height={44} grows={grows} style={styles.backGlass}>
        <Glyph name="back" size={18} ink={tokens.colorInkOnDark} weight={2.4} />
        <Text size={15} weight="semibold" accessible={false} style={styles.white}>
          {t('checkIn.title')}
        </Text>
      </Glass>
    </Pressable>
  );
}

function StackedTop({
  onBack,
  count,
  strip,
  warning,
  onBottom,
}: {
  onBack: (() => void) | null;
  count: ReactNode;
  strip: ReactNode;
  warning: ReactNode;
  onBottom: (bottom: number) => void;
}) {
  const { t } = useTranslation();

  return (
    <View
      style={styles.stacked}
      onLayout={({ nativeEvent: { layout } }) => onBottom(layout.y + layout.height)}
      testID="scan.stackedTop"
    >
      <View style={styles.stackedRow}>
        {onBack != null && <GlassBack onBack={onBack} grows />}
        <Text
          size={17}
          weight="bold"
          accessibilityRole="header"
          style={[styles.white, styles.stackedTitle]}
        >
          {t('checkIn.scan.title')}
        </Text>
        {count}
      </View>
      {strip}
      {warning != null && (
        <ScrollView style={styles.stackedWarn} alwaysBounceVertical={false}>
          {warning}
        </ScrollView>
      )}
    </View>
  );
}

/** Scan a code (sc-1301): the camera under ‹ Check-in, the count, the viewfinder, and each result said as a polite status. */
export function ScannerView({
  eventId,
  kind,
  cameFrom,
  onBack,
  onSearch,
}: {
  eventId: string;
  kind: LayoutKind;
  cameFrom?: string | undefined;
  onBack: () => void;
  onSearch: () => void;
}) {
  const { t } = useTranslation();
  useShownTitle(t('checkIn.scan.title'));
  useCoverStatusBar('light', false);
  const insets = useSafeAreaInsets();
  const { account } = useSignedIn();
  const door = useDoorList(eventId, account?.id ?? null, account?.name ?? null);
  const wayOn = useDoorWayOn(eventId, door.unavailable, cameFrom);
  const refused = useRefusedArrivals(
    account?.id ?? null,
    eventId,
    wayOn.focused && !door.unavailable,
  );
  const warning = refused.count > 0 && !door.unavailable ? <RefusedArrivals {...refused} /> : null;
  const { height } = useWindowDimensions();
  const portrait = kind === 'tabletPortrait';
  const stacked = useAccessibilitySizes() && portrait;
  const [stackedBottom, setStackedBottom] = useState(0);
  const [permission, requestPermission] = useCameraPermissions();
  const [shownScan, setShownScan] = useState<Shown | null>(null);
  const [undoable, setUndoable] = useState<ReadonlySet<string>>(new Set());
  const [told, setTold] = useState<{ words: string; tap: number } | null>(null);
  const reading = useRef(false);
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const now = useServerNow();
  const phase = usePhaseOf(event, now);
  const big = kind === 'phone';
  const tell = (words: string) => setTold((was) => ({ words, tap: (was?.tap ?? 0) + 1 }));
  const words = door.unavailable ? refusalSaid(t, wayOn.unsynced) : (told?.words ?? null);
  useReadOut(wayOn.focused ? words : null, {
    answer: door.unavailable ? undefined : told?.tap,
  });

  const asked = useRef(false);
  useEffect(() => {
    if (permission?.status !== 'undetermined' || asked.current) return;
    asked.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  useEffect(() => {
    if (kind !== 'tabletLandscape') return;
    let current = true;
    void api.event(eventId).then(
      (one) => current && setEvent(one),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, kind]);

  const checkIn = door.checkIn;
  const cameraOff = !door.unavailable && permission?.status === 'denied';
  const noList = !door.unavailable && door.restored && checkIn == null && door.offlineSince != null;
  const cameraOpen = permission?.granted === true && checkIn != null;
  const nothingNew = t('checkIn.scan.nothingNew');

  const read =
    shownScan == null || checkIn == null
      ? null
      : shownScan.kind === 'notOnList'
        ? ({ kind: 'notOnList' } as const)
        : rescanned(checkIn, shownScan.guestId);
  const people =
    read?.kind === 'guest' && shownScan?.kind === 'guest'
      ? checkIn == null
        ? null
        : peopleOf(t, read, checkIn, shownScan.twice, currentLocale())
      : null;

  const onScanned = async ({ data }: BarcodeScanningResult) => {
    if (reading.current || shownScan != null || checkIn == null || !door.accepts()) return;
    reading.current = true;
    const answer = (found: ScanRead, list: CheckIn) => {
      reading.current = false;
      if (!door.accepts()) return;
      setUndoable(new Set());
      if (found.kind === 'notOnList') {
        setShownScan({ kind: 'notOnList' });
        tell(t('checkIn.scan.notOnList'));
        return;
      }
      const twice = found.arrived != null;
      setShownScan({ kind: 'guest', guestId: found.guest.id, twice });
      tell(saidOf(peopleOf(t, found, list, twice, currentLocale()), twice, nothingNew));
    };
    if (!isCheckInCode(data)) {
      answer({ kind: 'notOnList' }, checkIn);
      return;
    }
    const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, data).catch(() => null);
    if (digest == null) {
      answer({ kind: 'notOnList' }, checkIn);
      return;
    }
    const list = await door.scanList();
    if (list == null) {
      reading.current = false;
      return;
    }
    answer(scanned(list, digest), list);
  };

  const arrive = (person: Person) => {
    void door.arrive(person.id).then((done) => {
      if (!door.accepts()) return;
      if (done === 'recorded') {
        setUndoable((was) => new Set(was).add(person.id));
        tell(t('checkIn.arrivedName', { name: person.name }));
      } else tell(t('checkIn.notRecorded'));
    });
  };
  const undo = (person: Person) => {
    void door.undo(person.id).then((done) => {
      if (!door.accepts()) return;
      if (done === 'undone') {
        setUndoable((was) => {
          const next = new Set(was);
          next.delete(person.id);
          return next;
        });
        tell(t('checkIn.undone'));
      } else tell(t('checkIn.notRecorded'));
    });
  };

  const offlineWords =
    door.offlineSince == null || checkIn == null
      ? null
      : door.waiting === 0
        ? t('checkIn.scan.offlineSince', {
            time: clockOf(zonedStamp(door.offlineSince, checkIn.timeZone)),
          })
        : t('checkIn.scan.offlineWaiting', {
            time: clockOf(zonedStamp(door.offlineSince, checkIn.timeZone)),
            count: door.waiting,
          });
  const countWords = checkIn == null ? null : countLine(t, checkIn.count);

  const panel = door.unavailable ? (
    <ScanUnavailable big={big} label={wayOn.label} unsynced={wayOn.unsynced} onBack={wayOn.go} />
  ) : cameraOff || noList ? (
    <Closed cameraOff={cameraOff} big={big} onSearch={onSearch} />
  ) : shownScan == null || read == null ? null : (
    <Result
      key={shownScan.kind === 'guest' ? shownScan.guestId : 'notOnList'}
      people={people}
      twice={shownScan.kind === 'guest' && shownScan.twice}
      undoable={undoable}
      big={big}
      onArrive={arrive}
      onUndo={undo}
      onNext={() => setShownScan(null)}
      onSearch={onSearch}
    />
  );
  const count =
    countWords == null || noList ? null : <CountChip words={countWords} grows={stacked} />;
  const strip =
    offlineWords == null ? null : <OfflineStrip words={offlineWords} fits={portrait && !stacked} />;
  const paused = panel != null;
  const camera =
    cameraOpen && !cameraOff ? (
      <>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={paused ? undefined : onScanned}
          testID="scan.camera"
        />
        {paused && <View style={styles.dim} pointerEvents="none" />}
      </>
    ) : null;
  const hint = (
    <Glass height={HINT} grows={stacked} style={[styles.hint, stacked && styles.fits]}>
      <Text size={15} weight="semibold" accessible={false} style={styles.white}>
        {t('checkIn.scan.pointAtCode')}
      </Text>
    </Glass>
  );
  const top = (
    <View style={[styles.top, kind === 'tabletLandscape' && styles.topWide]}>
      {!door.unavailable && <GlassBack onBack={onBack} grows={false} />}
      <View style={styles.title} pointerEvents="none">
        <Text size={17} weight="bold" accessibilityRole="header" style={styles.white}>
          {t('checkIn.scan.title')}
        </Text>
      </View>
    </View>
  );

  if (kind === 'tabletLandscape') {
    const shownEvent = event == null ? null : sidebarCardOf(event, phase);
    return (
      <View style={styles.side} testID="scan.screen">
        {door.unavailable && <Stack.Screen options={{ gestureEnabled: false }} />}
        <View
          style={[
            styles.camera,
            styles.grow,
            camera == null && styles.closed,
            { paddingTop: insets.top },
          ]}
        >
          {camera}
          {top}
          {cameraOpen && (
            <View style={styles.room} pointerEvents="none">
              <Viewfinder side={360} />
              {!paused && hint}
            </View>
          )}
        </View>
        <ScrollView
          style={styles.sidePanel}
          contentContainerStyle={[styles.sideBody, { paddingTop: insets.top + 22 }]}
        >
          {!noList && checkIn != null && (
            <GuestsCard
              kind={kind}
              event={shownEvent}
              tags={shownEvent == null ? [] : cardTags(shownEvent, now, t)}
              says={countWords ?? ''}
              arrived={
                checkIn.count.attended > 0 && checkIn.count.expected > 0
                  ? { attended: checkIn.count.attended, expected: checkIn.count.expected }
                  : null
              }
              line={t('checkIn.openedAt', { time: clockOf(checkIn.opensAt) })}
              step={null}
            />
          )}
          {strip}
          {warning}
          {panel ?? (
            <Text size={20} weight="bold" style={styles.head}>
              {t('checkIn.scan.pointAtCode')}
            </Text>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      style={[styles.camera, camera == null && styles.closed, { paddingTop: insets.top }]}
      testID="scan.screen"
    >
      {door.unavailable && <Stack.Screen options={{ gestureEnabled: false }} />}
      {camera}
      {stacked ? (
        <StackedTop
          onBack={door.unavailable ? null : onBack}
          count={count}
          strip={strip}
          warning={panel == null ? warning : null}
          onBottom={setStackedBottom}
        />
      ) : (
        <>
          {top}
          <View
            style={[
              styles.under,
              portrait && [
                styles.underWide,
                {
                  top: insets.top + UPRIGHT_HEAD_TOP,
                  maxHeight: uprightHeadMost(height, insets.top),
                },
              ],
            ]}
          >
            {count}
            {strip}
            {panel == null && warning != null && (
              <ScrollView
                style={
                  portrait
                    ? styles.warnWide
                    : [styles.warn, { maxHeight: phoneWarningMost(height) }]
                }
                alwaysBounceVertical={false}
              >
                {warning}
              </ScrollView>
            )}
          </View>
        </>
      )}
      {cameraOpen && (
        <View style={[styles.room, stacked && styles.stackedRoom]} pointerEvents="none">
          <Viewfinder side={stacked ? stackedFinder(height) : portrait ? UPRIGHT_FINDER : 248} />
          {!paused && hint}
        </View>
      )}
      {panel != null && (
        <View
          style={[
            styles.panelRoom,
            {
              top: (stacked ? stackedBottom : insets.top + CAMERA_TOP) + tokens.spaceMd,
              paddingBottom: portrait ? Math.max(insets.bottom, 36) : 0,
            },
          ]}
          pointerEvents="box-none"
        >
          <View style={portrait ? styles.float : styles.sheet}>
            {!portrait && <View style={styles.grip} />}
            <ScrollView
              style={styles.panelScroll}
              contentContainerStyle={
                portrait
                  ? styles.floatBody
                  : [styles.sheetBody, { paddingBottom: Math.max(insets.bottom, 34) }]
              }
              alwaysBounceVertical={false}
              testID="scan.panel"
            >
              {warning}
              {panel}
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
}

const CORNER = {
  tl: { left: 0, top: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 },
  tr: { right: 0, top: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 },
  br: {
    right: 0,
    bottom: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 18,
  },
  bl: { left: 0, bottom: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 },
} as const;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  fits: { flexShrink: 1 },
  white: { color: tokens.colorInkOnDark },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  body: { lineHeight: 15 * 1.45 },
  head: { lineHeight: 25, letterSpacing: 20 * -0.01 },
  camera: { flex: 1, backgroundColor: tokens.colorDark },
  closed: { backgroundColor: tokens.colorDarkInset },
  side: { flex: 1, flexDirection: 'row', backgroundColor: tokens.colorDark },
  top: {
    height: CAMERA_TOP,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceLg,
  },
  topWide: { height: 64, paddingHorizontal: tokens.spaceXxl },
  glassBack: { zIndex: 2 },
  backGlass: { gap: tokens.spaceXxs, paddingLeft: tokens.spaceMd, paddingRight: tokens.spaceXl },
  pressed: { opacity: tokens.opacityPressed },
  title: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  under: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXxl,
    alignItems: 'flex-start',
  },
  underWide: { position: 'absolute', right: tokens.spaceXxl, alignItems: 'flex-end' },
  warn: { alignSelf: 'stretch', flexGrow: 0 },
  warnWide: { width: 380, flexGrow: 0, flexShrink: 1 },
  stacked: {
    flexShrink: 1,
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXxl,
  },
  stackedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  stackedTitle: { flexGrow: 1, flexShrink: 0 },
  stackedWarn: { flexGrow: 0, flexShrink: 1 },
  stackedRoom: { flex: 0, flexGrow: 1, paddingVertical: tokens.spaceMd },
  chip: { gap: 7, paddingLeft: tokens.spaceMd, paddingRight: 14 },
  hint: { paddingHorizontal: tokens.spaceLg },
  room: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: FINDER_GAP },
  finder: { alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 42, height: 42, borderColor: tokens.colorInkOnDark },
  dim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: tokens.colorInk,
    opacity: 0.38,
  },
  panelRoom: { position: 'absolute', right: 0, bottom: 0, left: 0, justifyContent: 'flex-end' },
  panelScroll: { flexGrow: 0 },
  sheet: {
    flexShrink: 1,
    gap: tokens.spaceLg,
    paddingTop: 10,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: tokens.colorCard,
  },
  sheetBody: { gap: 18, paddingHorizontal: tokens.spaceXxl },
  grip: {
    width: 38,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
    backgroundColor: tokens.colorBorder,
  },
  float: {
    flexShrink: 1,
    alignSelf: 'center',
    width: UP_PANEL,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: tokens.colorCard,
  },
  floatBody: {
    gap: 18,
    paddingTop: 22,
    paddingBottom: tokens.spaceXxl,
    paddingHorizontal: tokens.spaceXxl,
  },
  sidePanel: {
    width: SIDE_PANEL,
    flexGrow: 0,
    backgroundColor: tokens.colorCard,
    borderTopLeftRadius: 24,
  },
  sideBody: { gap: 18, paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceXxl },
  result: { gap: 14 },
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  answerWords: { lineHeight: 17 * 1.4, paddingTop: 1 },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  bigDisc: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  amberDisc: {
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1.5,
    borderColor: tokens.colorAttentionBorder,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  hostLead: { width: 28, alignItems: 'center', alignSelf: 'flex-start', paddingTop: 2 },
  name: { lineHeight: 25, letterSpacing: 20 * -0.01, marginBottom: 4 },
  compName: { lineHeight: 16 * 1.3, marginBottom: 3 },
  seat: { lineHeight: 15 * 1.35, marginBottom: 2 },
  indent: { paddingLeft: 40 },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  strip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingVertical: 12,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionTint,
  },
  stripWords: { lineHeight: 14.5 * 1.4, color: tokens.colorInk },
});
