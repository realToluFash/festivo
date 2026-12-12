import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type KeptServiceTap,
  type KitchenStationsRead,
  type ServiceRead,
  answeredTaps,
  createKeptSender,
  goneAfter,
  hearServiceTaps,
  keepServiceTap,
  keptServiceTap,
  realtimeTopic,
  sendServiceTaps,
  sentAfterRead,
} from '@soirely/api-client';
import {
  type Freshness,
  type ServiceFreshness,
  type ItemState,
  type ServicePhase,
  type ShownFreshness,
  type TapRefusal,
  NEEDS_CONNECTION_KEYS,
  UNDO_MINUTES,
  connection,
  createServiceFreshness,
  freshnessKey,
  showsStrip,
  serverClock,
  movedTo,
  tapNow,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import type { TFunction } from 'i18next';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { followTopic } from '../../followTopic.ts';
import { dateLocale } from '../../i18n/index.ts';
import { flagWords } from '../../kit/flagWords.ts';
import { type PrintRecord, printsHere } from '../../kit/passPrinting.ts';
import {
  type FacedPlate,
  type StationItemLine,
  type StationMark,
  type StationTray,
  type StationView,
  notSentLine,
  openingStation,
  readPick,
  refusedAccess,
  rememberPick,
  runOutTaken,
  shownStationNames,
  shownStations,
  stationTime,
  stationView,
  stationsView,
  topOfHere,
  topicMessage,
  undoCloses,
  undoOpen,
  undoPlan,
  marksStanding,
  undoWords,
  withoutRefused,
} from '../../kit/kitchenStation.ts';
import { sendKeptOnReturn, sendingKeptOnTopic } from '../../kit/keptSender.ts';
import { useServerNow, useServerNowAt } from '../../kit/serverNow.ts';
import { storedServiceTaps } from '../../kit/serviceTaps.ts';
import { trayArrivals } from '../../kit/trayArrivals.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { useSignedIn } from '../../signedIn.ts';
import { tokens } from '../../theme/tokens.ts';
import { DestructiveButton, QuietButton, SecondaryButton } from '../Buttons.tsx';
import { Glyph } from '../NightCards.tsx';
import { readOut } from '../ReadOut.tsx';
import { Sheet, SheetActions } from '../Sheet.tsx';
import { StatusChip } from '../StatusChip.tsx';
import { Text } from '../Text.tsx';
import { useShownTitle } from '../useShownTitle.ts';
import { PrintControls, PrintFoot, PrintingPanel, TicketsPanel, printNote } from './PrintParts.tsx';
import {
  Chip,
  type Eta,
  FlagLine,
  FlaggedCount,
  GLYPH,
  type ListedStation,
  Quiet,
  Segments,
  StationList,
  Times,
} from './StationParts.tsx';
import { usePassPrinting } from './usePassPrinting.ts';

const REFETCH_AFTER_MS = 150;

type Loaded =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'refused'; access: 'floor' | 'none' }
  | { state: 'ok'; list: KitchenStationsRead; reads: ServiceRead[] };

interface Mine {
  state: ItemState;
  readyIn: Eta;
  at: number;
  tapKey: string | null;
}

interface Sizes {
  phone: boolean;
  side: number;
  table: number;
  line: number;
  item: number;
}

const slot = (courseId: string, key: string) => `${courseId}|${key}`;

/** The device's own marks drawn at once over the last read, until a read after they are sent replaces them. */
function withMine(reads: readonly ServiceRead[], mine: ReadonlyMap<string, Mine>): ServiceRead[] {
  if (mine.size === 0) return [...reads];

  return reads.map((read) => ({
    ...read,
    items: read.items.map((item) => {
      const own = mine.get(slot(read.course.id, item.key));
      if (own == null || item.state === 'runOut') return item;
      const at = new Date(own.at).toISOString();
      return {
        ...item,
        state: own.state,
        readyIn: own.state === 'preparing' ? own.readyIn : null,
        changedAt: at,
        preparingSince:
          own.state !== 'preparing' ? null : item.state === 'preparing' ? item.preparingSince : at,
      };
    }),
  }));
}

export function KitchenStationView({
  eventId,
  kind,
  onBack,
  from = null,
}: {
  eventId: string;
  kind: LayoutKind;
  onBack: () => void;
  /** The way in it opened from (sc-95382): its ‹ names Overview or Your night. */
  from?: 'overview' | 'night' | null;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const now = useServerNow();
  const accountId = useSignedIn().account?.id;
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const [station, setStation] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [moved, setMoved] = useState('');
  const [freshness, setFreshness] = useState<Freshness | null>(null);
  const [kept, setKept] = useState<KeptServiceTap[]>([]);
  const [notSent, setNotSent] = useState<TapRefusal[]>([]);
  const [mine, setMine] = useState<ReadonlyMap<string, Mine>>(new Map());
  const [undoable, setUndoable] = useState<ReadonlyMap<string, StationMark>>(new Map());
  const undoNow = useServerNowAt(undoCloses(undoable.values()));
  const [choosing, setChoosing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: string; line: string } | null>(null);
  const runOutOpener = useRef<ViewInstance | null>(null);
  const opener = useRef<ViewInstance | null>(null);
  const freshRef = useRef<ServiceFreshness | null>(null);
  const keptNow = useRef<readonly KeptServiceTap[]>([]);
  const answers = useMemo(() => answeredTaps(), []);
  const keep = useCallback((taps: KeptServiceTap[]) => {
    keptNow.current = taps;
    setKept(taps);
    freshRef.current?.waiting(taps.length);
  }, []);
  const yours = useRef<readonly string[] | undefined>(undefined);
  const lastReads = useRef<readonly ServiceRead[]>([]);
  const [arrivals] = useState(() => trayArrivals<StationTray>());
  const phase = useRef<ServicePhase>('on');
  const store = useMemo(() => storedServiceTaps(eventId), [eventId]);
  const phone = kind === 'phone';
  const z: Sizes = {
    phone,
    side: phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit,
    table: phone ? 28 : 34,
    line: phone ? 17 : 19,
    item: phone ? 20 : 24,
  };

  const keptSender = useMemo(() => createKeptSender(), []);
  const readStations = useMemo(
    () =>
      sentAfterRead(
        (signal) =>
          answers.read(async () => {
            const list = await api.kitchenStations(eventId, { signal });
            const reads = await Promise.all(
              list.fired.map((course) => api.serviceRead(eventId, course.id, { signal })),
            );

            return { list, reads };
          }),
        keptSender.send,
      ),
    [answers, eventId, keptSender],
  );
  const read = useCallback(
    async (signal?: AbortSignal): Promise<ServicePhase> => {
      try {
        const { list, reads } = await readStations(signal);
        phase.current = reads.at(-1)?.phase ?? 'on';
        lastReads.current = reads;
        setLoaded({ state: 'ok', list, reads });
        const standing = new Set([...keptNow.current, ...answers.held()].map((tap) => tap.key));
        setMine((was) => marksStanding(was, standing));
        return phase.current;
      } catch (error) {
        const access = refusedAccess(error);
        if (access != null) {
          setLoaded({ state: 'refused', access });
          return phase.current;
        }
        setLoaded((was) => (was.state === 'ok' ? was : { state: 'failed' }));
        throw error;
      }
    },
    [answers, readStations],
  );

  const sendNow = useCallback(async () => {
    await sendServiceTaps(store, (tap) => api.sendServiceTap(tap), {
      freshness: freshRef.current,
    });
  }, [store]);
  const send = keptSender.send;
  useEffect(() => keptSender.use(sendNow), [keptSender, sendNow]);
  useEffect(
    () =>
      hearServiceTaps(store, (sent) => {
        keep(sent.left);
        answers.answered(sent.accepted);
        const gone = goneAfter(new Set(), sent);
        if (gone.size > 0) setMine((was) => withoutRefused(was, gone));
        if (sent.refused.length > 0) {
          setNotSent((was) => [...was, ...sent.refused.flatMap((one) => one.lines)]);
          setUndoable((was) => withoutRefused(was, gone));
        }
        if (sent.refetch) void read().catch(() => undefined);
      }),
    [answers, store, read, keep],
  );

  useEffect(() => {
    if (accountId != null) void readPick(AsyncStorage, accountId, eventId).then(setPicked);
    void store.load().then(keep);
  }, [accountId, eventId, store, keep]);

  useEffect(() => {
    const fresh = createServiceFreshness({ read });
    freshRef.current = fresh;
    const unsubscribe = fresh.subscribe(setFreshness);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void read().catch(() => undefined), REFETCH_AFTER_MS);
    };
    fresh.start();
    const stopReturn = sendKeptOnReturn(send, AppState, connection);
    const live = followTopic(
      realtimeTopic('EventService', eventId),
      sendingKeptOnTopic(
        {
          subscribe: (signal) => api.serviceSubscription(eventId, { signal }),
          onData: (data) => {
            const message = topicMessage(data);
            if (message.kind === 'heartbeat') {
              fresh.message('heartbeat');
              return;
            }
            if (message.kind === 'phase') {
              fresh.message('phase', message.phase);
              return;
            }
            fresh.message('data');
            soon();
          },
          onGap: soon,
        },
        send,
      ),
    );

    const unsilent = fresh.whenSilent(live.reconnect);

    return () => {
      clearTimeout(timer);
      stopReturn();
      unsilent();
      live.stop();
      unsubscribe();
      fresh.stop();
      freshRef.current = null;
    };
  }, [eventId, read, send]);

  useEffect(() => {
    freshRef.current?.waiting(kept.length);
  }, [kept, freshness?.state]);

  useEffect(() => {
    if (loaded.state !== 'ok' || picked === undefined) return;
    const list = loaded.list;
    const was = yours.current;
    yours.current = list.allYours;
    if (was === undefined) {
      setStation(openingStation(list, picked));
      return;
    }
    const named = (ids: readonly string[]) =>
      ids.map((id) => ({ id, name: stationName(list, id) }));
    const to = movedTo(named(was), named(list.allYours));
    if (to != null) {
      setStation(to.asWellAs?.id ?? to.to.id);
      setMoved(
        to.asWellAs == null
          ? t('station.movedTo', { station: to.to.name })
          : t('station.movedAsWell', { station: to.to.name, also: to.asWellAs.name }),
      );
    } else if (list.yours != null && !list.allYours.includes(station ?? '')) {
      setStation(list.yours);
      setMoved(t('station.movedTo', { station: stationName(list, list.yours) }));
    }
    // The station shown is only moved by a change in theirs, never by a pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, picked, t]);

  const view: StationView | null = useMemo(() => {
    if (loaded.state !== 'ok' || station == null) return null;
    const shown = shownStations(loaded.list, station);
    const reads = withMine(loaded.reads, mine);
    const passId = loaded.list.stations[0]?.id ?? null;

    return shown.length > 1
      ? stationsView(shown, reads, now, t, passId)
      : stationView(station, reads, now, t, passId);
  }, [loaded, station, mine, now, t]);

  useEffect(() => {
    if (view == null || station == null) return;
    arrivals.show(
      station,
      view.here.map((one) => one.tray),
      (tray, said) =>
        readOut(t('station.arrived', { table: tray.table, count: tray.plates }), {
          onSaid: said,
        }),
    );
  }, [arrivals, view, station, t]);

  useEffect(() => () => arrivals.forget(), [arrivals]);
  const shownNames =
    loaded.state !== 'ok' || station == null
      ? ''
      : shownStationNames(loaded.list, station, dateLocale());
  useShownTitle(view == null ? null : t('station.title', { station: shownNames }));

  useEffect(() => (moved === '' ? undefined : readOut(moved)), [moved]);
  useEffect(() => (notice == null ? undefined : readOut(notice.line)), [notice]);

  const locale = dateLocale();
  const time = useCallback((at: Date | number | string) => stationTime(at, locale), [locale]);
  const printing = usePassPrinting({
    eventId,
    event: loaded.state === 'ok' ? loaded.list.event : '',
    view,
    freshness,
    t,
    time,
  });
  const ticketsOpener = useRef<ViewInstance | null>(null);
  const printingOpener = useRef<ViewInstance | null>(null);

  const pick = (id: string) => {
    setStation(id);
    setPicked(id);
    setListOpen(false);
    setChoosing(null);
    if (accountId != null)
      void rememberPick(AsyncStorage, accountId, eventId, id).catch(() => undefined);
    const name = loaded.state === 'ok' ? stationName(loaded.list, id) : '';
    setMoved(t('station.picked', { station: name }));
    arrivals.forget();
  };

  const markItem = async (line: StationItemLine, state: ItemState, readyIn: Eta) => {
    const key = slot(line.courseId, line.key);
    const at = serverClock.now().getTime();
    const tap = keptServiceTap(
      eventId,
      { kind: 'itemState', courseId: line.courseId, item: line.key, state, readyIn },
      { item: line.item.state },
      randomUUID(),
    );
    setChoosing(null);
    setMine((was) => new Map(was).set(key, { state, readyIn, at, tapKey: tap.key }));
    setUndoable((was) =>
      new Map(was).set(key, {
        courseId: line.courseId,
        key: line.key,
        was: line.item.state,
        to: state,
        tapKey: tap.key,
        at,
      }),
    );
    keep(await keepServiceTap(store, tap));
    await send();
  };

  const undo = async (line: StationItemLine) => {
    const key = slot(line.courseId, line.key);
    const one = undoable.get(key);
    if (one == null) return;
    setUndoable((was) => {
      const next = new Map(was);
      next.delete(key);
      return next;
    });
    const undone = (tapKey: string | null) =>
      setMine((was) =>
        new Map(was).set(key, {
          state: one.was,
          readyIn: null,
          at: serverClock.now().getTime(),
          tapKey,
        }),
      );
    undone(null);
    await send();
    let plan = undoPlan(one, await store.load(), lastReads.current);
    if (plan.kind === 'unknown') {
      await read().catch(() => undefined);
      plan = undoPlan(one, await store.load(), lastReads.current);
    }
    if (plan.kind === 'drop') {
      const left = (await store.load()).filter((tap) => tap.key !== plan.tapKey);
      await store.save(left);
      keep(left);
      return;
    }
    if (plan.kind === 'send') {
      const tap = keptServiceTap(
        eventId,
        { kind: 'undo', subject: plan.subject },
        plan.expected,
        randomUUID(),
      );
      undone(tap.key);
      keep(await keepServiceTap(store, tap));
      await send();
    }
  };

  const refusedOffline = (line: StationItemLine, kind: 'runOut' | 'markAvailable') => {
    const now = freshness == null ? 'send' : tapNow(kind, freshness);
    if (typeof now !== 'object') return false;
    setNotice({
      id: slot(line.courseId, line.key),
      line: t(now.refused ?? NEEDS_CONNECTION_KEYS[kind] ?? '', {
        item: itemName(t, line.name, line.course),
      }),
    });
    return true;
  };

  const askRunOut = (line: StationItemLine) => {
    const id = slot(line.courseId, line.key);
    setAsked(id);
    setChoosing(null);
    setNotice(null);
    if (refusedOffline(line, 'runOut')) return;
    setConfirming(id);
  };

  const forget = (id: string) => {
    const without = <V,>(was: ReadonlyMap<string, V>) => {
      const next = new Map(was);
      next.delete(id);
      return next;
    };
    setMine(without);
    setUndoable(without);
  };

  const runOut = async (line: StationItemLine) => {
    const id = slot(line.courseId, line.key);
    setConfirming(null);
    if (refusedOffline(line, 'runOut')) return;
    const seen =
      lastReads.current
        .find((one) => one.course.id === line.courseId)
        ?.items.find((one) => one.key === line.key)?.state ?? line.item.state;
    try {
      await api.runOutItem(eventId, line.courseId, line.key, { item: seen }, randomUUID());
      forget(id);
    } catch (error) {
      const taken = runOutTaken(error);
      if (taken != null) {
        forget(id);
        setNotice({
          id,
          line: t('station.runOut.taken', {
            item: itemName(t, line.name, line.course),
            name: taken.name,
            time: time(taken.at),
          }),
        });
      }
    }
    await read().catch(() => undefined);
  };

  const markAvailable = async (line: StationItemLine) => {
    setNotice(null);
    if (refusedOffline(line, 'markAvailable')) return;
    await api
      .markItemAvailable(eventId, line.courseId, line.key, randomUUID())
      .catch(() => undefined);
    await read().catch(() => undefined);
  };

  const isKept = (line: StationItemLine) =>
    kept.some(
      (tap) =>
        tap.kind === 'itemState' &&
        tap.path.includes(encodeURIComponent(line.courseId)) &&
        tap.body.item === line.key,
    );

  const backLabel =
    from == null
      ? t('station.back')
      : from === 'overview'
        ? t('eventNav.overview')
        : t('myNight.title');

  const page = (children: ReactNode) => (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.body, phone && styles.bodyPhone]}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          style={[styles.back, { minHeight: z.side }]}
          testID="station.back"
        >
          {from == null ? (
            <Text size={15} weight="semibold" style={styles.accent}>
              {backLabel}
            </Text>
          ) : (
            <View style={styles.backTo}>
              <Text
                size={15}
                weight="semibold"
                style={styles.accent}
                importantForAccessibility="no"
              >
                ‹
              </Text>
              <Text size={15} weight="semibold" style={styles.accent}>
                {backLabel}
              </Text>
            </View>
          )}
        </Pressable>
        {children}
      </ScrollView>
    </View>
  );

  if (loaded.state === 'refused') {
    const r = loaded.access;
    return page(
      <View style={styles.refused} testID={`station.refused.${r}`}>
        <Text size={22} weight="bold" accessibilityRole="header">
          {t(`station.refused.${r}Title`)}
        </Text>
        <Text size={16} style={styles.secondary}>
          {t(`station.refused.${r}Line`)}
        </Text>
        <Quiet
          label={t('station.refused.back')}
          side={z.side}
          onPress={onBack}
          testID="station.refused.back"
        />
      </View>,
    );
  }

  if (loaded.state === 'failed') {
    return page(
      <View style={styles.refused} testID="station.failed">
        <Text size={16}>{t('station.failed')}</Text>
        <Quiet
          label={t('station.tryAgain')}
          side={z.side}
          onPress={() => void read().catch(() => undefined)}
          testID="station.tryAgain"
        />
      </View>,
    );
  }

  if (loaded.state === 'loading' || picked === undefined) return page(null);

  const list = loaded.list;
  const you = list.you;
  const listed: ListedStation[] = list.stations.map((one) => ({
    id: one.id,
    name: one.name,
    people:
      one.people.length === 0
        ? null
        : one.people
            .map((person) => (person.you ? t('station.you', { name: person.name }) : person.name))
            .join(', '),
  }));
  const strip =
    freshness == null || !showsStrip(freshness) ? null : (
      <Strip freshness={freshness} time={time} />
    );

  if (station == null || view == null) {
    return page(
      <View style={styles.landing} testID="station.landing">
        <Text size={z.table} weight="bold" accessibilityRole="header">
          {t('station.pickTitle')}
        </Text>
        <Text size={16} style={styles.secondary}>
          {t('station.pickLine', { you })}
        </Text>
        {strip}
        <StationList current={null} stations={listed} side={z.side} onPick={pick} />
      </View>,
    );
  }

  const facing = (
    <Facing
      view={view}
      z={z}
      time={time}
      print={
        printsHere(view)
          ? { record: printing.record, onPrint: (trayId) => printing.printTray(trayId) }
          : null
      }
    />
  );
  const left = (
    <Left
      view={view}
      z={z}
      station={stationName(list, station)}
      compact={kind === 'tabletPortrait'}
      choosing={choosing}
      onChoose={setChoosing}
      onMark={(line, state, readyIn) => void markItem(line, state, readyIn)}
      onUndo={(line) => void undo(line)}
      undoable={(line) => {
        const one = undoable.get(slot(line.courseId, line.key));
        return one != null && undoOpen(one, undoNow) ? one : null;
      }}
      isKept={isKept}
      time={time}
      asked={asked}
      opener={runOutOpener}
      notice={notice}
      onRunOut={askRunOut}
      onAvailable={(line) => void markAvailable(line)}
      onNoticeDone={() => setNotice(null)}
    />
  );
  const confirmLine = view.left.find((line) => slot(line.courseId, line.key) === confirming);
  const heading = view.pass ? null : <Heading view={view} z={z} />;

  return (
    <>
      {page(
        <>
          <View style={styles.header}>
            <Pressable
              ref={opener}
              onPress={() => setListOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('station.titleSaid', { station: shownNames })}
              style={[styles.title, { minHeight: z.side }]}
              testID="station.title"
            >
              <Text
                size={phone ? 26 : 30}
                weight="bold"
                accessibilityRole="header"
                style={styles.titleWords}
              >
                {t('station.title', { station: shownNames })}
              </Text>
              <Glyph paths={GLYPH.chevron} ink={tokens.colorInk} side={22} />
            </Pressable>
            <Text size={15} weight="medium" style={styles.secondary}>
              {t('station.headerLine', {
                you,
                course: view.latest ?? t('station.noCourseFired'),
                event: list.event,
              })}
            </Text>
            {strip}
            {printsHere(view) && (
              <PrintControls
                side={z.side}
                off={printing.off}
                autoOn={printing.ios && printing.settings.auto}
                ticketsRef={ticketsOpener}
                printingRef={printingOpener}
                onTickets={printing.openTickets}
                onPrinting={printing.openPrinting}
              />
            )}
          </View>
          {moved !== '' && (
            <View style={styles.moved} testID="station.moved">
              <Glyph paths={GLYPH.info} ink={tokens.colorAccentText} side={18} circle />
              <Text size={16} weight="semibold">
                {moved}
              </Text>
            </View>
          )}
          {notSent.length > 0 && (
            <View style={styles.notSent} accessibilityRole="alert" testID="station.notSent">
              <Text size={16} weight="bold">
                {t('service.notSent.heading')}
              </Text>
              {notSent.map((line, index) => (
                <Text key={index} size={16}>
                  {notSentLine(t, line, loaded.reads)}
                </Text>
              ))}
              <Quiet
                label={t('station.gotIt')}
                side={z.side}
                onPress={() => setNotSent([])}
                testID="station.notSent.ok"
              />
            </View>
          )}
          {kind === 'tabletLandscape' ? (
            <View style={styles.columns}>
              <View style={styles.main}>{facing}</View>
              <View style={styles.aside}>
                {left}
                {heading}
              </View>
            </View>
          ) : kind === 'tabletPortrait' ? (
            <View style={styles.stack}>
              {left}
              {facing}
              {heading}
            </View>
          ) : (
            <View style={styles.stack}>
              {facing}
              {left}
              {heading}
            </View>
          )}
        </>,
      )}
      <Sheet
        open={listOpen}
        onClose={() => setListOpen(false)}
        scrimLabel={t('station.closeList')}
        opener={opener}
        docked
        testID="station.sheet"
      >
        <View style={styles.sheet}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {t('station.listTitle')}
          </Text>
          <Text size={15} style={styles.secondary}>
            {t('station.listLine', { event: list.event })}
          </Text>
          <StationList current={station} stations={listed} side={z.side} onPick={pick} />
          <Quiet
            label={t('station.close')}
            side={z.side}
            onPress={() => setListOpen(false)}
            testID="station.sheet.close"
          />
        </View>
      </Sheet>
      <Sheet
        open={confirmLine != null}
        onClose={() => setConfirming(null)}
        scrimLabel={t('station.runOut.cancel')}
        opener={runOutOpener}
        testID="station.runOut.sheet"
      >
        {confirmLine != null && (
          <RunOutConfirm
            item={itemName(t, confirmLine.name, confirmLine.course)}
            n={confirmLine.toDish}
            phone={phone}
            onCancel={() => setConfirming(null)}
            onGo={() => void runOut(confirmLine)}
          />
        )}
      </Sheet>
      <Sheet
        open={printsHere(view) && printing.panel === 'tickets'}
        onClose={printing.close}
        scrimLabel={t('station.print.closeTickets')}
        opener={ticketsOpener}
        docked
        testID="station.tickets"
      >
        <TicketsPanel
          c={printing.choices}
          here={printing.here}
          roll={printing.settings.roll}
          staleAt={printing.asOf}
          phone={phone}
          onWhich={printing.pickWhich}
          onPrint={printing.printChosen}
          onCancel={printing.close}
        />
      </Sheet>
      <Sheet
        open={printsHere(view) && printing.panel === 'printing'}
        onClose={printing.close}
        scrimLabel={t('station.print.closePrinting')}
        opener={printingOpener}
        docked
        testID="station.printing"
      >
        <PrintingPanel
          settings={printing.settings}
          ios={printing.ios}
          pickerClosed={printing.pickerClosed}
          networkRefused={printing.networkRefused}
          phone={phone}
          side={z.side}
          onRoll={printing.setRoll}
          onSwitch={printing.pressSwitch}
          onChange={printing.changePrinter}
          onSettings={() => void Linking.openSettings()}
          onClose={printing.close}
        />
      </Sheet>
    </>
  );
}

/** Run out asks first; in a row Cancel comes first, and stacked on the phone Run out is on top. */
function RunOutConfirm({
  item,
  n,
  phone,
  onCancel,
  onGo,
}: {
  item: string;
  n: number;
  phone: boolean;
  onCancel: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation();
  const go = (
    <DestructiveButton
      label={t('station.runOut.confirm')}
      onPress={onGo}
      stacked={phone}
      testID="station.runOut.go"
    />
  );
  const keep = (
    <QuietButton
      label={t('station.runOut.cancel')}
      onPress={onCancel}
      testID="station.runOut.cancel"
    />
  );
  return (
    <View style={styles.confirm}>
      <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
        {t('station.runOut.question', { item })}
      </Text>
      <Text size={tokens.typeBodyPhone.size}>{t('station.runOut.stillNeed', { count: n })}</Text>
      <Text size={tokens.typeBodyPhone.size} style={styles.secondary}>
        {t('station.runOut.lead')}
      </Text>
      <SheetActions>
        {phone ? go : keep}
        {phone ? keep : go}
      </SheetActions>
    </View>
  );
}

function Strip({ freshness, time }: { freshness: ShownFreshness; time: (at: Date) => string }) {
  const { t } = useTranslation();
  const connected = freshness.state === 'connected';
  const words = t(freshnessKey(freshness), {
    time: freshness.state === 'notStarted' ? '' : time(freshness.asOf),
    count: freshness.state === 'noConnection' ? freshness.waiting : 0,
  });
  return (
    <View style={styles.strip} accessibilityRole="text" testID="station.strip">
      {connected ? (
        <View style={styles.dot} />
      ) : (
        <Glyph paths={GLYPH.offline} ink={tokens.colorInkSecondary} side={15} />
      )}
      <Text size={14} weight="medium" style={[styles.secondary, styles.shrink]}>
        {words}
      </Text>
    </View>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text size={19} weight="bold" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
        {count != null && count !== '' && (
          <View style={styles.count}>
            <Text size={13} weight="semibold" style={styles.secondary}>
              {count}
            </Text>
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

function Empty({ words }: { words: string }) {
  return (
    <View style={styles.empty}>
      <Text size={17} style={styles.secondary}>
        {words}
      </Text>
    </View>
  );
}

function stationName(list: KitchenStationsRead, id: string | null): string {
  return list.stations.find((one) => one.id === id)?.name ?? '';
}

function itemName(t: TFunction, name: string | null, course: string | null): string {
  const item = name ?? t('station.chefsChoice');
  return course == null ? item : t('station.courseItem', { course, item });
}

function hereLine(t: TFunction, tray: StationTray, time: (at: string) => string): string {
  return tray.hereSince == null
    ? t('station.trayLine', { waiter: tray.waiter, count: tray.plates })
    : t('station.hereLine', {
        waiter: tray.waiter,
        count: tray.plates,
        time: time(tray.hereSince),
      });
}

export function trayReading(
  t: TFunction,
  tray: StationTray,
  faced: readonly FacedPlate[],
  time: (at: string) => string,
): string {
  const seat = (plate: FacedPlate) => t('station.seat', { seat: plate.seat });
  const flagged = faced
    .filter((plate) => plate.flagged)
    .map((plate) =>
      t(plate.markThis ? 'station.saidFlaggedPlateMark' : 'station.saidFlaggedPlate', {
        seat: seat(plate),
        flags: flagWords(t, plate.flags, 'name').join(', '),
      }),
    );
  const plates = faced.map((plate) =>
    [
      seat(plate),
      plate.items.length === 0
        ? t('station.saidNothing')
        : plate.items
            .map((item) => {
              const name = itemName(t, item.name, item.course);
              return item.runOut && item.mark == null
                ? t('station.runOut.said', { item: name })
                : name;
            })
            .join(', '),
      plate.variant ?? '',
    ]
      .filter((words) => words !== '')
      .join(', '),
  );
  return [
    [
      tray.table,
      tray.paused ? t('station.saidPaused') : '',
      hereLine(t, tray, time).replaceAll(' · ', ', '),
    ]
      .filter((words) => words !== '')
      .join(', '),
    flagged.length > 0 ? t('station.saidFlagged', { plates: flagged.join('; ') }) : '',
    t('station.saidFromLeft', { plates: plates.join('; ') }),
  ]
    .filter((words) => words !== '')
    .join('. ');
}

function PausedChip({ trayId }: { trayId: string }) {
  const { t } = useTranslation();
  return (
    <StatusChip
      look={{ tone: 'paused', shape: 'bars' }}
      word={t('station.paused')}
      testID={`station.paused.${trayId}`}
    />
  );
}

function Facing({
  view,
  z,
  time,
  print,
}: {
  view: StationView;
  z: Sizes;
  time: (at: string) => string;
  print: { record: PrintRecord; onPrint: (trayId: string) => void } | null;
}) {
  const { t } = useTranslation();
  const trays = view.here;
  return (
    <Section
      title={t('station.asYouFace')}
      count={trays.length > 1 ? t('station.traysHere', { count: trays.length }) : ''}
    >
      {!view.fired ? (
        <Empty words={t('station.empty.noCourse')} />
      ) : trays.length === 0 ? (
        <Empty words={t('station.empty.noTray')} />
      ) : (
        trays.map((one, index) => {
          const top = index === 0 ? topOfHere(trays) : { framed: false, arrivedFirst: false };
          const note = print == null ? '' : printNote(t, print.record, one.tray.id, time);
          return (
            <View
              key={`${one.tray.id}|${one.tray.station ?? ''}`}
              style={[styles.tray, top.framed && styles.trayFirst]}
            >
              <View
                accessible
                accessibilityLabel={`${top.arrivedFirst ? `${t('station.arrivedFirst')} ` : ''}${trayReading(t, one.tray, one.faced, time)}${note === '' ? '' : `. ${note}`}`}
                testID={`station.here.${one.tray.id}`}
              >
                <View style={styles.trayHead}>
                  <View style={styles.grow}>
                    {one.tray.station != null && (
                      <Text size={z.line} weight="bold" style={styles.accent}>
                        {one.tray.station}
                      </Text>
                    )}
                    <Text size={z.table} weight="bold">
                      {one.tray.table}
                    </Text>
                    <Text size={z.line} weight="medium" style={styles.secondary}>
                      {hereLine(t, one.tray, time)}
                    </Text>
                  </View>
                  {one.tray.paused && <PausedChip trayId={one.tray.id} />}
                  {one.tray.flagged > 0 && <FlaggedCount n={one.tray.flagged} />}
                </View>
                {one.faced.map((plate, at) => (
                  <View key={plate.plateId} style={[styles.plate, at > 0 && styles.sep]}>
                    <View style={styles.pos}>
                      <Text size={15} weight="bold">
                        {String(plate.position)}
                      </Text>
                    </View>
                    <View style={styles.grow}>
                      <Text size={z.line} weight="semibold">
                        {[t('station.seat', { seat: plate.seat }), plate.variant ?? '']
                          .filter((words) => words !== '')
                          .join(' · ')}
                      </Text>
                      {plate.items.length === 0 ? (
                        <Text size={z.line} style={styles.secondary}>
                          {t('station.nothingFromHere')}
                        </Text>
                      ) : (
                        plate.items.map((item) => (
                          <View key={`${item.course ?? ''}|${item.key}`} style={styles.itemLine}>
                            <Text size={z.item} weight="bold" style={styles.grow}>
                              {itemName(t, item.name, item.course)}
                            </Text>
                            {item.mark === 'on' && <Chip status="on" big={!z.phone} />}
                            {item.mark === 'notOn' && <Chip status="off" big={!z.phone} />}
                            {item.preparing && item.mark == null && (
                              <Chip status="preparing" big={!z.phone} />
                            )}
                            {item.runOut && item.mark == null && (
                              <Chip status="runOut" big={!z.phone} />
                            )}
                          </View>
                        ))
                      )}
                      {plate.flagged && (
                        <FlagLine flags={flagWords(t, plate.flags, 'name')} size={z.line} />
                      )}
                      {plate.markThis && (
                        <View style={styles.markLine} testID={`station.markThis.${plate.plateId}`}>
                          <Text size={z.line} weight="bold" style={styles.grow}>
                            {t('station.markThisPlate')}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                ))}
              </View>
              {print != null && (
                <PrintFoot
                  record={print.record}
                  trayId={one.tray.id}
                  table={one.tray.table}
                  side={z.side}
                  line={z.phone ? 15 : 16}
                  time={time}
                  onPrint={() => print.onPrint(one.tray.id)}
                />
              )}
            </View>
          );
        })
      )}
    </Section>
  );
}

function Left({
  view,
  z,
  station,
  compact,
  choosing,
  onChoose,
  onMark,
  onUndo,
  undoable,
  isKept,
  time,
  asked,
  opener,
  notice,
  onRunOut,
  onAvailable,
  onNoticeDone,
}: {
  view: StationView;
  z: Sizes;
  station: string;
  compact: boolean;
  choosing: string | null;
  onChoose: (id: string | null) => void;
  onMark: (line: StationItemLine, state: ItemState, readyIn: Eta) => void;
  onUndo: (line: StationItemLine) => void;
  undoable: (line: StationItemLine) => StationMark | null;
  isKept: (line: StationItemLine) => boolean;
  time: (at: number | string) => string;
  asked: string | null;
  opener: RefObject<ViewInstance | null>;
  notice: { id: string; line: string } | null;
  onRunOut: (line: StationItemLine) => void;
  onAvailable: (line: StationItemLine) => void;
  onNoticeDone: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Section title={t('station.leftToDish')}>
      {!view.fired ? (
        <Empty words={t('station.empty.noCourse')} />
      ) : view.left.length === 0 ? (
        <Empty words={t('station.empty.noItem', { station })} />
      ) : (
        <View style={styles.leftList}>
          {compact
            ? pairs(view.left).map((row) => (
                <View
                  key={row.map((line) => slot(line.courseId, line.key)).join('|')}
                  style={styles.leftStrip}
                >
                  {row.map(card)}
                  {row.length === 1 && <View style={styles.itemCardStrip} />}
                </View>
              ))
            : view.left.map(card)}
        </View>
      )}
    </Section>
  );

  function card(line: StationItemLine) {
    const id = slot(line.courseId, line.key);
    const name = itemName(t, line.name, line.course);
    const out = line.runOut;
    const prep = line.item.state === 'preparing';
    const held = line.heldUp != null;
    const status = out != null ? 'runOut' : held ? 'heldUp' : prep ? 'preparing' : 'ready';
    const lineWords = [
      held
        ? t('station.heldUpFor', { count: line.heldUp ?? 0 })
        : prep && line.item.readyIn != null
          ? t('station.readyInLine', { count: line.item.readyIn })
          : '',
      prep && line.waiting > 0 ? t('station.waiting', { count: line.waiting }) : '',
    ].filter((words) => words !== '');
    const one = out == null ? undoable(line) : null;
    const chosen = prep ? ((line.item.readyIn ?? null) as Eta) : undefined;
    const ref = id === asked ? opener : undefined;
    return (
      <View
        key={id}
        style={[styles.itemCard, compact && styles.itemCardStrip]}
        testID={`station.left.${line.key}`}
      >
        <View style={styles.itemHead}>
          <View style={styles.grow}>
            <Text size={z.line + 1} weight="bold">
              {name}
            </Text>
            {out == null ? (
              <Text size={z.line} weight="semibold" style={styles.tabular}>
                {t('station.toDish', { count: line.toDish })}
              </Text>
            ) : (
              line.waitingForChoice > 0 && (
                <Text size={z.line} weight="semibold" style={styles.tabular}>
                  {t('station.runOut.waiting', { count: line.waitingForChoice })}
                </Text>
              )
            )}
          </View>
          <Chip
            status={status}
            words={out == null ? undefined : t('station.runOut.at', { time: time(out.at) })}
            big
          />
        </View>
        {out == null && lineWords.length > 0 && (
          <Text
            size={z.line - 2 < 15 ? 15 : z.line - 2}
            weight="semibold"
            style={held ? styles.broken : styles.attention}
          >
            {lineWords.join(' · ')}
          </Text>
        )}
        {isKept(line) && <Chip status="kept" />}
        {out != null ? (
          <SecondaryButton
            label={t('station.runOut.available')}
            onPress={() => onAvailable(line)}
            stacked
            accessibilityLabel={t('station.runOut.availableSaid', { item: name })}
            ref={ref}
            testID={`station.available.${line.key}`}
          />
        ) : (
          <View style={styles.lineActions}>
            <View style={styles.segments}>
              <Segments
                item={name}
                id={line.key}
                preparing={prep || choosing === id}
                side={z.side}
                onReady={() => (prep ? onMark(line, 'ready', null) : onChoose(null))}
                onPreparing={() => onChoose(id)}
              />
            </View>
            <DestructiveButton
              label={t('station.runOut.action')}
              onPress={() => onRunOut(line)}
              stacked={false}
              accessibilityLabel={t('station.runOut.actionSaid', { item: name })}
              ref={ref}
              testID={`station.runOut.${line.key}`}
            />
          </View>
        )}
        {out == null && (choosing === id || prep) && (
          <Times
            item={name}
            id={line.key}
            chosen={chosen}
            side={z.side}
            onPick={(eta) => onMark(line, 'preparing', eta)}
          />
        )}
        {one != null && (
          <View style={styles.undo}>
            <Text size={14} style={[styles.secondary, styles.grow]}>
              {t(undoWords(one), {
                time: time(one.at),
                count: UNDO_MINUTES,
              })}
            </Text>
            <Quiet
              label={t('station.undo')}
              side={z.side}
              onPress={() => onUndo(line)}
              testID={`station.undo.${line.key}`}
            />
          </View>
        )}
        {notice?.id === id && (
          <View
            style={styles.notice}
            accessibilityRole="alert"
            testID={`station.notice.${line.key}`}
          >
            <View style={styles.noticeWords}>
              <Glyph paths={GLYPH.info} ink={tokens.colorInk} side={18} circle />
              <Text size={16} style={styles.grow}>
                {notice.line}
              </Text>
            </View>
            <Quiet
              label={t('station.gotIt')}
              side={z.side}
              onPress={onNoticeDone}
              testID={`station.notice.ok.${line.key}`}
            />
          </View>
        )}
      </View>
    );
  }
}

function pairs<T>(all: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let at = 0; at < all.length; at += 2) rows.push(all.slice(at, at + 2));
  return rows;
}

function Heading({ view, z }: { view: StationView; z: Sizes }) {
  const { t } = useTranslation();
  const trays = view.heading;
  return (
    <Section
      title={t('station.headingHere')}
      count={trays.length > 0 ? t('station.trays', { count: trays.length }) : ''}
    >
      {!view.fired ? (
        <Empty words={t('station.empty.noCourse')} />
      ) : trays.length === 0 ? (
        <Empty words={t('station.empty.noHeading')} />
      ) : (
        <View style={styles.card}>
          {trays.map((tray, index) => {
            const counts = tray.needs.map((need) =>
              t('station.itemCount', {
                item: itemName(t, need.name, need.course),
                count: need.count,
              }),
            );
            return (
              <View
                key={`${tray.id}|${tray.station ?? ''}`}
                style={[styles.headRow, index > 0 && styles.sep]}
                accessible
                accessibilityLabel={[
                  tray.table,
                  tray.waiter,
                  tray.paused ? t('station.paused') : '',
                  ...counts,
                  tray.flagged > 0 ? t('station.flagged', { count: tray.flagged }) : '',
                ]
                  .filter((words) => words !== '')
                  .join(', ')}
                testID={`station.heading.${tray.id}`}
              >
                {tray.station != null && (
                  <Text size={z.line} weight="bold" style={styles.accent}>
                    {tray.station}
                  </Text>
                )}
                <View style={styles.headTop}>
                  <Text size={z.line + 3} weight="bold" style={styles.grow}>
                    {t('station.headingRow', { table: tray.table, waiter: tray.waiter })}
                  </Text>
                  {tray.paused && <PausedChip trayId={tray.id} />}
                </View>
                <View style={styles.counts}>
                  {counts.map((words) => (
                    <Text key={words} size={z.line} weight="semibold">
                      {words}
                    </Text>
                  ))}
                  {tray.flagged > 0 && <FlaggedCount n={tray.flagged} />}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  markLine: { flexDirection: 'row', marginTop: tokens.spaceXxs },
  page: { flex: 1, backgroundColor: tokens.colorPage },
  body: { padding: tokens.space3xl, gap: tokens.spaceXl, paddingBottom: 96 },
  bodyPhone: { padding: tokens.spaceXl, paddingBottom: 96 },
  back: { minHeight: tokens.sizeHit, justifyContent: 'center', alignSelf: 'flex-start' },
  backTo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  accent: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  tabular: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
  header: { gap: tokens.spaceXs },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    alignSelf: 'flex-start',
  },
  titleWords: { flexShrink: 1 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 24 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  shrink: { flexShrink: 1 },
  landing: { gap: tokens.spaceMd },
  moved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  notSent: {
    gap: tokens.spaceXs,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
  },
  columns: { flexDirection: 'row', gap: tokens.space3xl, alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0 },
  aside: { width: 400, gap: tokens.space3xl },
  stack: { gap: tokens.space3xl },
  section: { gap: tokens.spaceSm },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHit,
  },
  count: {
    minHeight: 26,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorNeutralFill,
  },
  empty: {
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  card: {
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  tray: {
    padding: tokens.spaceXl,
    gap: tokens.spaceXs,
    marginBottom: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  trayFirst: { borderWidth: 2, borderColor: tokens.colorAccent },
  trayHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingBottom: tokens.spaceSm,
  },
  plate: { flexDirection: 'row', gap: tokens.spaceLg, paddingVertical: tokens.spaceLg },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  pos: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  itemLine: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 36 },
  leftList: { gap: tokens.spaceLg },
  leftStrip: { flexDirection: 'row', gap: tokens.spaceLg, alignItems: 'flex-start' },
  itemCard: {
    padding: tokens.spaceXl,
    gap: tokens.spaceSm,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  itemCardStrip: { flex: 1, minWidth: 0 },
  itemHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  undo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  lineActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  segments: { flexGrow: 1, flexBasis: 200, minWidth: 0 },
  notice: {
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
  },
  noticeWords: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  confirm: { flexShrink: 1, gap: tokens.spaceLg, padding: tokens.space3xl },
  headRow: { paddingVertical: tokens.spaceLg, gap: tokens.spaceXs },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  counts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceLg },
  sheet: { flexShrink: 1, gap: tokens.spaceMd, padding: tokens.space3xl },
  refused: {
    padding: tokens.space3xl,
    gap: tokens.spaceSm,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
});
