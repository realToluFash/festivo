import {
  type OrganisationEvent,
  type QueuedPress,
  type Schedule,
  type ScheduleItemPress,
  pressedAtOf,
  realtimeTopic,
  withPresses,
} from '@soirely/api-client';
import {
  type MoveOpen,
  moveOpened,
  moveRequest,
  moveSeen,
  moveStepOf,
  moveUpdated,
  nightDayOf,
  nightTracks,
  nightView,
  roleHolds,
  seenAgain,
  serverClock,
  timeSlot,
  todayTrackParam,
  zonedAt,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { followReadingAgain } from '../followTopic.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  type NightLost,
  type NightShownItem,
  endNowFor,
  isUnreachable,
  lostWords,
  minutesOld,
  nightItemsOf,
  pressSaid,
  subWords,
  trackLabel,
} from '../kit/night.ts';
import {
  type NightMoved,
  type NotUndone,
  movedKey,
  moveRefusalOf,
  goneLandsOn,
  nightChosenRow,
  nightMovePlaces,
  movedTitles,
  notUndoneOf,
  notUndoneWords,
} from '../kit/nightMove.ts';
import { nightPressQueue, storedPresses } from '../kit/nightPresses.ts';
import { pressedCardsOf, runOfShowCardOf } from '../kit/runOfShowCard.ts';
import {
  isFromCard,
  leftNight,
  putUpRunOfShowCard,
  rememberEventDayPush,
} from '../runOfShowCards.ts';
import { useSignedIn } from '../signedIn.ts';
import { useServerNow } from '../kit/serverNow.ts';
import type { LayoutKind } from '../layout/classify.ts';
import { tokens } from '../theme/tokens.ts';
import { useOpenSheet } from '../openSheets.ts';
import { useModalOpen } from '../updateRequired.ts';
import { usePhaseOf } from './Events.tsx';
import {
  type NightActs,
  ChosenPanel,
  MovePanel,
  LostAlert,
  NightCards,
  NightHead,
  NightSkeleton,
  NightStrip,
  NothingToday,
  TrackMenu,
  UndoRefusedAlert,
  ViewOnly,
  nightStyles,
} from './NightCards.tsx';
import { type NightChosenMove } from './NightMove.tsx';
import { useReadOut } from './ReadOut.tsx';
import { PageToast } from './Summary.tsx';
import { SETTLED_MS, Screen } from './Screen.tsx';
import { bodyEdges } from './bodyEdges.ts';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { PushedTitle, pushedBody } from './PushedTop.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { EscapeAsBack } from './EscapeAsBack.tsx';

const READ_AGAIN_MS = 10_000;
const SEND_AGAIN_MS = 10_000;

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; schedule: Schedule };

/** The night as whoever runs it presses it through (sc-3895): Now, Next and Later for one track, every press kept on the device until the API has it. */
export function useNight(eventId: string) {
  const [queue] = useState(() => nightPressQueue(storedPresses(eventId)));
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const [waiting, setWaiting] = useState<QueuedPress[]>([]);
  const [online, setOnline] = useState(true);
  const [freshAt, setFreshAt] = useState(() => serverClock.now());
  const [lost, setLost] = useState<NightLost | null>(null);
  const [sent, setSent] = useState(0);
  const sending = useRef(false);
  const again = useRef(false);
  const waitingCount = useRef(0);
  const held = useRef(false);
  const live = useRef(true);

  useEffect(() => {
    waitingCount.current = waiting.length;
  }, [waiting]);

  const reached = useCallback(() => {
    setOnline(true);
    setFreshAt(serverClock.now());
  }, []);

  const read = useCallback(() => {
    void api.schedule(eventId).then(
      (schedule) => {
        if (!live.current) return;
        setLoad({ kind: 'loaded', schedule });
        reached();
      },
      (error: unknown) => {
        if (!live.current) return;
        if (isUnreachable(error)) setOnline(false);
        setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' }));
      },
    );
  }, [eventId, reached]);

  const flush = useCallback(async () => {
    if (sending.current) {
      again.current = true;
      return;
    }
    sending.current = true;
    try {
      do {
        again.current = false;
        const before = (await queue.load()).length;
        const result = await queue.send((press) =>
          api.pressScheduleItem(press.eventId, press.itemId, press.kind, {
            key: press.key,
            pressedAt: press.pressedAt,
            ...(press.fromCard === true ? { fromCard: true } : {}),
          }),
        );
        const left = await queue.load();

        if (!live.current) return;
        setWaiting(left);
        if (result.schedule != null) {
          const schedule = result.schedule;

          setLoad({ kind: 'loaded', schedule });
        }
        const last = result.lost.at(-1);

        if (last != null) {
          setLost({ title: last.press.title, by: last.by, said: last.said });
          read();
        }
        if (result.left.length > 0) {
          held.current = true;
          setOnline(false);
        } else if (before > 0) {
          reached();
          if (held.current) setSent((n) => n + 1);
          held.current = false;
        }
      } while (again.current);
    } finally {
      sending.current = false;
    }
  }, [queue, read, reached]);

  const tryNow = useCallback(() => {
    read();
    void flush();
  }, [read, flush]);

  const took = useCallback(
    (schedule: Schedule) => {
      if (!live.current) return;
      setLoad({ kind: 'loaded', schedule });
      reached();
    },
    [reached],
  );

  useEffect(() => {
    live.current = true;
    read();
    void api.event(eventId).then(
      (one) => live.current && setEvent(one),
      () => undefined,
    );
    void api.notificationSettings().then(
      (settings) => {
        const eventDay = settings.find((one) => one.category === 'event_day');
        if (eventDay != null) void rememberEventDayPush(eventDay.push.on);
      },
      () => undefined,
    );
    void queue.load().then((kept) => {
      if (!live.current) return;
      setWaiting(kept);
      if (kept.length > 0) void flush();
    });
    const stop = followReadingAgain(
      realtimeTopic('EventSchedule', eventId),
      () => api.scheduleSubscription(eventId),
      read,
      READ_AGAIN_MS,
    );
    const timer = setInterval(() => {
      if (waitingCount.current > 0) void flush();
    }, SEND_AGAIN_MS);
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') tryNow();
    });

    return () => {
      live.current = false;
      leftNight();
      stop();
      clearInterval(timer);
      foreground.remove();
    };
  }, [eventId, queue, read, flush, tryNow]);

  const press = useCallback(
    async (kind: ScheduleItemPress, item: NightShownItem): Promise<QueuedPress> => {
      const pressed: QueuedPress = {
        key: randomUUID(),
        pressedAt: pressedAtOf(serverClock.now()),
        eventId,
        itemId: item.id,
        kind,
        title: item.title,
        ...(isFromCard(eventId) ? { fromCard: true } : {}),
      };
      const kept = await queue.keep(pressed);

      if (live.current) {
        setWaiting(kept);
        setLost(null);
      }
      void flush();

      return pressed;
    },
    [eventId, queue, flush],
  );

  return {
    load,
    event,
    waiting,
    online,
    freshAt,
    lost,
    sent,
    press,
    tryNow,
    took,
    dismiss: () => setLost(null),
  };
}

export function NightView({
  eventId,
  kind,
  back,
  title,
  titleRef,
  onEvent,
  onEndNow,
  track,
}: {
  eventId: string;
  kind: LayoutKind;
  /** Above the title, at the top of what scrolls: a tablet's Back. */
  back: ReactNode;
  title: string;
  titleRef: RefObject<TextHandle | null>;
  onEvent: (event: OrganisationEvent) => void;
  onEndNow: () => void;
  /** The track shown first, as Today's Open run of show names it (sc-29875). */
  track?: string | undefined;
}) {
  const { t } = useTranslation();
  const night = useNight(eventId);
  const { event } = night;

  useEffect(() => {
    if (event != null) onEvent(event);
  }, [event, onEvent]);

  if (night.load.kind === 'failed')
    return (
      <Screen edges={bodyEdges(kind)} contentStyle={pushedBody(kind)}>
        {back}
        <PushedTitle kind={kind} title={title} titleRef={titleRef}>
          <Text size={15} style={styles.secondary} accessibilityRole="alert" testID="night.failed">
            {t('runView.failed')}
          </Text>
        </PushedTitle>
      </Screen>
    );

  return (
    <Shown
      eventId={eventId}
      night={night}
      schedule={night.load.kind === 'loaded' ? night.load.schedule : null}
      kind={kind}
      back={back}
      title={title}
      titleRef={titleRef}
      onEndNow={onEndNow}
      track={track}
    />
  );
}

/** The clock reading an open Move is judged at, in the schedule's zone (sc-3894). */
function clockOn(schedule: Schedule): string {
  return zonedAt(serverClock.now(), schedule.timeZone);
}

function Shown({
  eventId,
  night,
  schedule,
  kind,
  back: backTop,
  title,
  titleRef,
  onEndNow,
  track: first,
}: {
  eventId: string;
  night: ReturnType<typeof useNight>;
  schedule: Schedule | null;
  kind: LayoutKind;
  back: ReactNode;
  title: string;
  titleRef: RefObject<TextHandle | null>;
  onEndNow: () => void;
  track?: string | undefined;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const insets = useSafeAreaInsets();
  const serverNow = useServerNow();
  const { event } = night;
  const phase = usePhaseOf(event, serverNow);
  const shown = schedule == null ? null : withPresses(schedule, night.waiting);
  const timeZone = shown?.timeZone ?? event?.timeZone ?? 'UTC';
  const now = zonedAt(serverNow, timeZone);
  const items = shown == null ? [] : nightItemsOf(shown);
  const tracks = nightTracks(items, now);
  const today = nightDayOf(now);
  const [trackKey, setTrackKey] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [moving, setMoving] = useState<MoveOpen | null>(null);
  /** The hub can bring the host's own move before its answer, so the Move pressed keeps the schedule it was pressed on until then. */
  const [movePressed, setMovePressed] = useState<{ moving: MoveOpen; on: Schedule } | null>(null);
  const moveBusy = movePressed != null;
  const movingNow = useRef(moving);

  useEffect(() => {
    movingNow.current = moving;
  }, [moving]);
  const [moved, setMoved] = useState<NightMoved | null>(null);
  const [notUndone, setNotUndone] = useState<NotUndone | null>(null);
  /** The toast closes itself after Undo; an Undo that never reached the API shows it again. */
  const undoAgain = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [said, setSaid] = useState<{ words: string; count: number } | null>(null);
  /** Lands on Later's heading when `id` is null or has no row there. */
  const [back, setBack] = useState<{ id: string | null } | null>(null);
  const rows = useRef(new Map<string, ViewInstance>());
  const laterHeading = useRef<TextHandle | null>(null);
  const track =
    tracks.find((one) => one.key === trackKey) ??
    tracks.find((one) => todayTrackParam(one) === first) ??
    tracks[0] ??
    null;
  const view = track == null ? null : nightView(track, now, timeZone);
  const label = track == null ? '' : trackLabel(track, today, locale, t);
  const chosenRow = nightChosenRow(view, items, chosen, moving);
  const inLater = view?.later.some((row) => row.item.id === chosen) ?? false;
  const moveShown = movePressed != null && movePressed.moving === moving ? movePressed.on : shown;
  const moveUpdate =
    moveShown == null || moving == null || moving.id !== chosen
      ? moving
      : moveUpdated(moveShown, moving, clockOn(moveShown));

  if (moveUpdate !== moving) setMoving(moveUpdate);
  const moveStep =
    moveShown == null || moveUpdate == null || moveUpdate.id !== chosen
      ? null
      : moveStepOf(moveShown, moveUpdate);
  const deleted = moveStep?.kind === 'deleted' ? moveStep : null;
  const sheetOpen = kind !== 'tabletLandscape' && (chosenRow != null || deleted != null);
  const sheetShown = useModalOpen(sheetOpen);
  const manage = event != null && roleHolds(event, 'run_of_show.manage');
  const endNow = event != null && endNowFor(items, now, event, phase === 'happening_now');
  const phone = kind === 'phone';

  useEffect(() => {
    if (back == null) return undefined;
    const later = setTimeout(
      () =>
        moveScreenReaderFocus(
          (back.id == null ? undefined : rows.current.get(back.id)) ?? laterHeading.current,
        ),
      SETTLED_MS,
    );

    return () => clearTimeout(later);
  }, [back]);

  const recipient = useSignedIn().account?.id ?? null;
  const carded = useRef(new Set<string>());
  const pressedOn = useRef(schedule);

  useEffect(() => {
    pressedOn.current = schedule;
  }, [schedule]);

  // Each press puts up its track's card here, and each send rewrites it with what is still waiting (sc-66580).
  useEffect(() => {
    const base = pressedOn.current;
    if (base == null || event == null || recipient == null) return;
    for (const { track: one, view: cardView, asOf, ends } of pressedCardsOf(
      base,
      night.waiting,
      carded.current,
      serverClock.now(),
    )) {
      const words = runOfShowCardOf(
        event.name,
        trackLabel(one, nightDayOf(asOf), locale, t),
        one,
        cardView,
        asOf,
        night.waiting.length,
        locale,
        t,
      );

      void putUpRunOfShowCard(
        { eventId: event.id, day: one.day, place: one.place, recipient },
        words,
      ).catch(() => undefined);
      if (ends) carded.current.delete(one.key);
    }
  }, [night.waiting, event, recipient, locale, t]);

  const sentCount = useRef(night.sent);

  useEffect(() => {
    if (night.sent === sentCount.current) return;
    sentCount.current = night.sent;
    setSaid((was) => ({ words: t('night.sent'), count: (was?.count ?? 0) + 1 }));
  }, [night.sent, t]);

  useReadOut(said?.words ?? null, { quietAtMount: true, answer: said?.count });

  const close = () => {
    if (deleted != null) setBack({ id: goneLandsOn(view?.later ?? [], deleted.back) });
    else if (chosen != null) setBack({ id: chosen });
    setChosen(null);
    setMoving(null);
  };
  useOpenSheet(sheetOpen, close);
  const say = (words: string) => setSaid((was) => ({ words, count: (was?.count ?? 0) + 1 }));
  const backOut = () => (moveStep == null || !inLater ? close() : setMoving(null));
  const applyMove = () => {
    if (shown == null || moving?.place == null || moveStep?.kind !== 'changes' || moveBusy) return;
    const was = moving;
    const request = moveRequest(shown.items, was.id, moving.place);
    const settle = (next: MoveOpen | null) => setMoving((now) => (now === was ? next : now));

    setMovePressed({ moving: was, on: shown });
    void api.moveScheduleItem(eventId, was.id, request.place, request.seen).then(
      (result) => {
        setMovePressed(null);
        night.took(result.schedule);
        setNotUndone(null);
        setMoved({
          undo: result.undo,
          count: result.moved,
          key: movedKey(result.undo),
          titles: movedTitles(shown, result.undo),
          tries: 0,
        });
        if (movingNow.current !== was) return;
        setBack({ id: was.id });
        setChosen(null);
        setMoving(null);
      },
      (error: unknown) => {
        setMovePressed(null);
        const refusal = moveRefusalOf(error, shown);

        const stale = (now: Schedule) => {
          night.took(now);
          settle({
            ...seenAgain(now.items, was, clockOn(now)),
            stale: true,
            refused: null,
            offline: false,
            seen: moveSeen(now.items, was.id),
          });
        };

        if (refusal.kind === 'stale') stale(refusal.schedule);
        else if (refusal.kind === 'outside')
          settle({ ...was, refused: refusal.outside, offline: false });
        else if (refusal.kind === 'gone')
          void api.schedule(eventId).then(stale, () => settle({ ...was, offline: true }));
        else settle({ ...was, offline: true });
      },
    );
  };
  const undoMove = (done: NightMoved) => {
    if (undoAgain.current) return;
    setNotUndone(null);
    undoAgain.current = true;
    void api.undoScheduleMove(eventId, done.undo).then(
      (now) => {
        undoAgain.current = false;
        setMoved(null);
        night.took(now);
        say(t('night.moveUndone'));
      },
      (error: unknown) => {
        const refused = (why: NotUndone) => {
          setNotUndone(why);
          say(notUndoneWords(why, t));
        };

        undoAgain.current = false;
        if (notUndoneOf(error, done.titles, null) === 'offline') {
          setMoved({ ...done, tries: done.tries + 1 });
          refused('offline');
          return;
        }
        setMoved(null);
        void api.schedule(eventId).then(
          (now) => {
            night.took(now);
            refused(notUndoneOf(error, done.titles, now));
          },
          () => refused(notUndoneOf(error, done.titles, null)),
        );
      },
    );
  };
  const move: NightChosenMove = {
    places: shown == null || chosen == null ? [] : nightMovePlaces(shown.items, chosen, manage),
    step: moveStep,
    busy: moveBusy,
    onOpen: () => {
      if (chosen != null && shown != null)
        setMoving(moveOpened(shown.items, chosen, null, clockOn(shown)));
    },
    onPlace: (place) => {
      if (chosen != null && shown != null)
        setMoving(moveOpened(shown.items, chosen, place, clockOn(shown)));
    },
    onMove: applyMove,
    onLeave: () => (inLater ? setMoving(null) : close()),
  };
  const act = (how: ScheduleItemPress, item: NightShownItem) => {
    if (shown == null || track == null) return;
    carded.current.add(track.key);
    if (how === 'skip' && item.id === chosen) setBack({ id: item.id });
    setChosen(null);
    setMoving(null);
    void night.press(how, item).then((pressed) => {
      const words = pressSaid(pressed, withPresses(shown, [pressed]), track.key, now, t);

      setSaid((was) => ({ words, count: (was?.count ?? 0) + 1 }));
    });
  };
  const acts: NightActs = {
    done: (item) => act('done', item),
    skip: (item) => act('skip', item),
    start: (item) => act('start', item),
    choose: (item) => {
      setChosen(item.id);
      setMoving(null);
    },
    row: (itemId, node) => {
      if (node == null) rows.current.delete(itemId);
      else rows.current.set(itemId, node);
    },
  };
  const panel =
    chosenRow != null && view != null ? (
      <ChosenPanel
        row={chosenRow}
        view={view}
        locale={locale}
        manage={manage}
        move={move}
        onClose={close}
        acts={acts}
      />
    ) : deleted != null && moving != null ? (
      <MovePanel title={moving.title} step={deleted} locale={locale} move={move} onClose={close} />
    ) : null;

  return (
    <View style={styles.split}>
      <Screen edges={bodyEdges(kind)} style={styles.grow} contentStyle={pushedBody(kind)}>
        {backTop}
        <PushedTitle kind={kind} title={title} titleRef={titleRef}>
          <NightHead
            subtitle={
              event == null
                ? null
                : t('night.eventAt', { name: event.name, ...timeSlot(now, locale) })
            }
            view={view}
            label={label}
            sub={view == null ? '' : subWords(view, locale, t)}
            many={tracks.length > 1}
            menuOpen={menuOpen}
            onMenu={() => setMenuOpen(!menuOpen)}
          />
        </PushedTitle>
        {menuOpen && view != null && track != null && tracks.length > 1 && (
          <TrackMenu
            tracks={tracks.map((one) => ({
              key: one.key,
              label: trackLabel(one, today, locale, t),
            }))}
            current={track.key}
            onChoose={(key) => {
              setTrackKey(key);
              setMenuOpen(false);
              close();
            }}
          />
        )}
        {shown != null && (
          <NightStrip
            online={night.online}
            age={minutesOld(night.freshAt, serverNow)}
            waiting={night.waiting.length}
            onTry={night.tryNow}
          />
        )}
        {shown != null && event != null && !manage && <ViewOnly />}
        {night.lost != null && (
          <LostAlert
            title={night.lost.title}
            words={lostWords(night.lost, timeZone, locale, t)}
            onDismiss={night.dismiss}
          />
        )}
        {notUndone != null && (
          <UndoRefusedAlert
            words={notUndoneWords(notUndone, t)}
            onDismiss={() => setNotUndone(null)}
          />
        )}
        {shown == null ? (
          <NightSkeleton layout={kind} />
        ) : view == null ? (
          <NothingToday />
        ) : (
          <NightCards
            view={view}
            label={label}
            layout={kind}
            locale={locale}
            manage={manage}
            endNow={endNow}
            chosen={chosen}
            acts={acts}
            heading={laterHeading}
            onEndNow={onEndNow}
          />
        )}
      </Screen>
      {kind === 'tabletLandscape' && panel != null && (
        <View style={[nightStyles.docked, { paddingBottom: insets.bottom }]}>{panel}</View>
      )}
      {kind !== 'tabletLandscape' && (
        <Modal
          transparent
          visible={sheetShown}
          animationType={phone ? 'slide' : 'fade'}
          statusBarTranslucent
          navigationBarTranslucent
          supportedOrientations={['landscape', 'portrait']}
          onRequestClose={backOut}
        >
          <EscapeAsBack />
          <View
            style={[nightStyles.scrim, phone ? nightStyles.scrimPhone : nightStyles.scrimDialog]}
            accessibilityViewIsModal
            onAccessibilityEscape={backOut}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={close}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            {panel != null && (
              <View
                style={[
                  phone ? nightStyles.sheet : nightStyles.dialog,
                  phone && { paddingBottom: insets.bottom + tokens.spaceXl },
                ]}
              >
                {panel}
              </View>
            )}
          </View>
        </Modal>
      )}
      {moved != null && (
        <PageToast
          words={t('night.moved', { count: moved.count })}
          id={`${moved.key}.${String(moved.tries)}`}
          action={{ label: t('toast.undo'), onPress: () => undoMove(moved) }}
          onClose={() => {
            if (!undoAgain.current) setMoved(null);
          }}
          bottom={Math.max(insets.bottom, tokens.spaceLg)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  split: { flex: 1, flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
});
