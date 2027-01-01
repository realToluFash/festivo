import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import type { ServiceTapStep } from '@soirely/api-client';
import { ApiError } from '@soirely/api-client';
import {
  type FloorRead,
  type GuestRequestRead,
  type HeldChoice,
  type NextAsk,
  type NextHeld,
  type NextOffer,
  type NextTray,
  type NextPlate,
  type NextView,
  type PlateStage,
  type QueueMoved,
  DECLINE_REASON_MAX,
  NEEDS_CONNECTION_KEYS,
  PLATES_PER_TRIP,
  UNDO_MINUTES,
  hasFlags,
  heldGuests,
  nextView,
  sectionsMoved,
  tapNow,
  typedWithin,
} from '@soirely/domain';
import { useIsFocused } from 'expo-router';
import { type TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { type AskNews, askNews, askTitle, openAskNow } from '../kit/askWords.ts';
import { blockName } from '../kit/blockName.ts';
import { itemName } from '../kit/goingWords.ts';
import {
  heldRunOutLine,
  heldRunOutResult,
  keptRunOutSteps,
  landedLine,
  runOutChoices,
} from '../kit/runOutWords.ts';
import { type RequestLine, cardActions, refusalWords } from '../kit/floorRequestWords.ts';
import type { NextCard } from '../kit/nextRequests.ts';
import { type UndoKept, keptSubjects, undoLasts } from '../kit/nextUndo.ts';
import { type RequestClosing, useFloor } from '../kit/useFloor.ts';
import { toastFor } from '../kit/queueFollow.ts';
import { useHearQueue, useQueueFollow } from '../kit/useQueueFollow.ts';
import { undoDocks } from '../layout/undoBand.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { Field, TextField } from './Field.tsx';
import {
  FlagWords,
  Moved,
  NotSent,
  type SectionRefs,
  Strip,
  UndoLine,
  clock,
  movedLine,
} from './FloorScreen.tsx';
import { UndoBand, useBandFoot } from './UndoBand.tsx';
import { AskCard, AskOpen, AskingLine, Offline, useAnswer } from './AskAtTable.tsx';
import { Glyph } from './Glyph.tsx';
import { NextRequestClosed } from './NextRequestClosed.tsx';
import { NextTrayRefusal } from './NextTrayRefusal.tsx';
import { NextTrayInHand, type TrayStep, Waiting, Who, dishOf } from './NextTrayInHand.tsx';
import { KeptStepChip, ServiceOfflineNotice } from './ServiceOffline.tsx';
import { MOVED_UP_PATHS, QueueGlyph, TagPill } from './QueueParts.tsx';
import { ReadOut, useAnnounce } from './ReadOut.tsx';
import { PageToast } from './Summary.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';
import { useNextRequests } from './useNextRequests.ts';

interface NextUndo extends UndoKept {
  tapKey?: string;
  trayId: string | undefined;
  line: string;
  until: Date;
  /** The stages the step left its plates at, which its Undo sends as expected. */
  after: Record<string, PlateStage>;
}

const SAID_UNREAD = {
  loading: 'service.next.title',
  failed: 'service.floor.loadFailed',
  refused: 'service.floor.refused.title',
} as const;

function stages(plates: readonly NextPlate[]): Record<string, PlateStage> {
  return Object.fromEntries(plates.map((one) => [one.plate.id, one.plate.stage]));
}

/** Next (sc-1361): the tray in hand, the person's open requests, the next tray, and who is waiting on the kitchen, from Floor's read. */
export function NextScreen({
  eventId,
  saysMoved,
}: {
  eventId: string;
  /** Whether Next is the tab showing, the one that says the moved line. */
  saysMoved: boolean;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const kind = useLayout().kind;
  const phone = kind === 'phone';
  const wide = kind === 'tabletLandscape';
  const { fontScale } = useWindowDimensions();
  const docked = undoDocks(fontScale);
  const [room, setRoom] = useState(0);
  const foot = useBandFoot();
  const floor = useFloor(eventId);
  const [offeredUndo, setUndo] = useState<NextUndo | null>(null);
  const announce = useAnnounce();
  const [trayRefusal, setTrayRefusal] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [afterTray, setAfterTray] = useState<string | null>(null);
  const [failedCheck, setFailedCheck] = useState<string | null>(null);
  const [sendingBack, setSendingBack] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [moved, setMoved] = useState<string | null>(null);
  const [openAsk, setOpenAsk] = useState<string | null>(null);
  const answering = useAnswer(eventId, floor.freshness, floor.retry);
  const trayWas = useRef<{ id: string; table: string } | null>(null);
  const trayRefusalCounts = useRef(new Map<string, number>());
  const yoursWas = useRef<SectionRefs | null>(null);
  const says = useRef(saysMoved);
  useEffect(() => {
    says.current = saysMoved;
  }, [saysMoved]);

  const read = floor.seen.kind === 'shown' ? floor.seen.floor : null;
  const locale = dateLocale();
  const view: NextView | null = read == null ? null : nextView(read, locale);
  const inHand = view?.tray ?? null;
  const keptOn = keptSubjects(floor.kept);
  const inFront = useIsFocused();
  const { cards, lines, heading, ...asked } = useNextRequests({
    read,
    view,
    here: saysMoved && inFront,
    floor,
    refusalOf: (request, line) => refusalWords(t, request, line, locale),
    announce,
  });
  useHearQueue(eventId, read);
  const queue = useQueueFollow(eventId);
  const [toastN, setToastN] = useState(() => queue.told?.n ?? 0);
  const [toast, setToast] = useState<QueueMoved | null>(null);
  const toastNow = toastFor(queue.told, toastN, saysMoved);
  if (toastNow.shownN !== toastN) {
    setToastN(toastNow.shownN);
    setToast(toastNow.show);
  }

  useEffect(() => {
    if (read == null) return;
    const was = yoursWas.current;
    yoursWas.current = read.yours.map((one) => ({ id: one.id, name: one.name }));
    const now =
      was == null
        ? null
        : sectionsMoved(
            was.map((one) => one.id),
            read.yours,
          );
    if (now == null) return;
    const line = movedLine(t, was ?? [], read.yours);
    setMoved(line);
    if (line != null && says.current) announce(line);
  }, [announce, read, t]);

  const undo =
    (offeredUndo?.tapKey != null && floor.unsaved.has(offeredUndo.tapKey)) ||
    (offeredUndo?.trayId != null && trayHasAnotherWaiter(read, offeredUndo.trayId))
      ? null
      : undoLasts(offeredUndo, keptOn);
  if (undo !== offeredUndo) setUndo(undo);

  useEffect(() => {
    if (read == null) return;
    const was = trayWas.current;
    trayWas.current = inHand == null ? null : { id: inHand.tray.id, table: inHand.tray.table };
    if (was == null || inHand != null || trayHasAnotherWaiter(read, was.id)) return;
    const table = read.courses[0]?.tables.find((one) => one.key === was.table);
    if (table != null && heldGuests(read, [table]).length > 0) setAfterTray(was.table);
  }, [read, inHand]);

  const landedSaid = useRef(new Set<string>());
  const landedNow = view?.landed.map((one) => landedLine(t, one)) ?? [];
  const landedKey = landedNow.join('\n');
  useEffect(() => {
    const fresh = landedKey === '' ? [] : landedKey.split('\n');
    const unsaid = fresh.filter((line) => !landedSaid.current.has(line));
    landedSaid.current = new Set(fresh);
    if (unsaid.length > 0) announce(unsaid.join(' '));
  }, [announce, landedKey]);

  const asksSaid = useRef<ReadonlySet<string> | null>(null);
  const newsNow: AskNews[] | null =
    view == null
      ? null
      : [
          ...view.asks.map((one) => ({
            key: askKey(one),
            line: askTitle(t, one, blockName(t, one.table)),
          })),
          ...view.available.map((one) => ({
            key: `available ${one.courseId} ${one.key}`,
            line: t('service.ask.available', { item: itemName(t, one.name) }),
          })),
        ];
  const newsKey = newsNow == null ? null : JSON.stringify(newsNow);
  useEffect(() => {
    if (newsKey == null) return;
    const news = askNews(asksSaid.current, JSON.parse(newsKey) as AskNews[]);
    asksSaid.current = news.said;
    if (news.line != null) announce(news.line);
  }, [announce, newsKey]);

  useEffect(() => {
    if (undo == null) return;
    const timer = setTimeout(() => setUndo(null), Math.max(0, undo.until.getTime() - Date.now()));

    return () => clearTimeout(timer);
  }, [undo]);

  if (floor.seen.kind !== 'shown' || read == null || view == null) {
    const unread = floor.seen.kind === 'shown' ? 'loading' : floor.seen.kind;

    return (
      <View style={[styles.page, styles.centred, { paddingTop: insets.top }]}>
        <Text size={16} weight="medium">
          {t(SAID_UNREAD[unread])}
        </Text>
        {unread === 'failed' && (
          <SecondaryButton
            label={t('service.floor.tryAgain')}
            onPress={floor.retry}
            testID="next.retry"
          />
        )}
      </View>
    );
  }

  const made = (
    step: ServiceTapStep,
    plates: Record<string, PlateStage>,
    line: string,
    undoOf: { subject: string; after: Record<string, PlateStage> } | null,
    { replaceNotOn = false }: { replaceNotOn?: boolean } = {},
  ) => {
    setRefused(null);
    setTrayRefusal(null);
    const kept = floor.freshness.state === 'noConnection';
    const trayId =
      'trayId' in step ? step.trayId : step.kind === 'sendBack' ? inHand?.tray.id : undefined;
    const refusalsBefore = trayId == null ? undefined : trayRefusalCounts.current.get(trayId);
    void floor
      .tap(
        step,
        { plates },
        {
          replaceNotOn,
          onTrayRefused: (owner, immediate) => {
            if (trayId == null) return;
            trayRefusalCounts.current.set(trayId, (trayRefusalCounts.current.get(trayId) ?? 0) + 1);
            trayWas.current = null;
            setAfterTray(null);
            setUndo((was) => (was?.trayId === trayId ? null : was));
            if (!immediate) return;
            const message = t('service.notSent.trayNotYours', { name: owner });
            setTrayRefusal(message);
            announce(message);
          },
        },
      )
      .then((tap) => {
        if (
          tap == null ||
          (trayId != null && trayRefusalCounts.current.get(trayId) !== refusalsBefore)
        )
          return;
        announce(line);
        setUndo(
          undoOf == null || tap.replacedNotOn
            ? null
            : {
                ...undoOf,
                tapKey: tap.key,
                trayId,
                line,
                kept,
                until: new Date(Date.now() + UNDO_MINUTES * 60_000),
              },
        );
      });
  };

  const trayStep = (step: TrayStep) => {
    if (inHand == null) return;
    const on = stages(inHand.plates);
    const id = inHand.tray.id;
    const table = blockName(t, inHand.table);

    switch (step.kind) {
      case 'mark':
      case 'bringAfter': {
        setFailedCheck(null);
        const mark = step.kind === 'bringAfter' ? 'bringAfter' : step.mark;
        const line =
          step.kind === 'bringAfter'
            ? t('service.next.step.bringAfter', { item: step.item, who: step.who })
            : t('service.next.step.mark', {
                item: step.item,
                mark: t(`service.mark.${step.mark}`),
                who: step.who,
              });
        made(
          { kind: 'mark', trayId: id, plateId: step.plateId, item: step.key, mark },
          { [step.plateId]: on[step.plateId] ?? 'dishing' },
          line,
          { subject: step.plateId, after: { [step.plateId]: on[step.plateId] ?? 'dishing' } },
          { replaceNotOn: step.kind === 'bringAfter' && step.runOut },
        );
        return;
      }
      case 'takeOff':
        made(
          { kind: 'takeOff', trayId: id, plateId: step.plateId },
          { [step.plateId]: on[step.plateId] ?? 'dishing' },
          t('service.next.step.takeOff', { who: step.who }),
          { subject: step.plateId, after: { [step.plateId]: 'toServe' } },
        );
        return;
      case 'check':
        if (step.left > 0) {
          setFailedCheck(id);
          announce(t('service.next.leftLine', { count: step.left }));
          return;
        }
        setFailedCheck(null);
        made({ kind: 'check', trayId: id }, on, t('service.next.step.check'), {
          subject: id,
          after: Object.fromEntries(Object.keys(on).map((one) => [one, 'checked' as const])),
        });
        return;
      case 'take':
        made({ kind: 'takeToTable', trayId: id }, on, t('service.next.step.take', { table }), {
          subject: id,
          after: Object.fromEntries(Object.keys(on).map((one) => [one, 'onItsWay' as const])),
        });
        return;
      case 'tick': {
        const flagged = hasFlags(step.plate.guest);
        const now = tapNow(flagged ? 'flaggedTick' : 'tick', floor.freshness);
        if (typeof now === 'object') {
          setRefused(t(NEEDS_CONNECTION_KEYS.flaggedTick ?? '', { name: step.who }));
          return;
        }
        made(
          { kind: 'tick', trayId: id, plateId: step.plate.plate.id },
          { [step.plate.plate.id]: 'onItsWay' },
          t('service.next.step.tick', { who: step.who }),
          { subject: step.plate.plate.id, after: { [step.plate.plate.id]: 'served' } },
        );
        return;
      }
      case 'allServed': {
        const after = { ...on };
        for (const one of step.ticked) after[one.plate.id] = 'served';
        made({ kind: 'allServed', trayId: id }, on, t('service.next.step.allServed'), {
          subject: id,
          after,
        });
        return;
      }
      case 'sendBack':
        setSendingBack(null);
        made(
          { kind: 'sendBack', plateId: step.plate.plate.id, reason: step.reason },
          { [step.plate.plate.id]: step.plate.plate.stage },
          t('service.floor.step.sentBack', {
            guest: step.who,
            items: dishOf(t, step.plate),
            reason: t(`service.sentBack.${step.reason}`),
          }),
          { subject: step.plate.plate.id, after: { [step.plate.plate.id]: 'toServe' } },
        );
        return;
      case 'pause':
      case 'carryOn':
        made(
          { kind: step.kind === 'pause' ? 'pauseTray' : 'carryOn', trayId: id },
          on,
          t(step.kind === 'pause' ? 'service.next.step.pause' : 'service.next.step.carryOn'),
          { subject: id, after: on },
        );
        return;
    }
  };

  const start = (offer: NextOffer) => {
    setUndo(null);
    setTrayRefusal(null);
    const now = tapNow('startTray', floor.freshness);
    if (typeof now === 'object') {
      setRefused(t(NEEDS_CONNECTION_KEYS.startTray ?? ''));
      return;
    }
    setRefused(null);
    setStarting(true);
    void api
      .startServiceTray(eventId, offer.courseId, offer.table.key)
      .then((trayId) => {
        const line = t('service.next.step.start', { table: blockName(t, offer.table) });
        announce(line);
        setUndo({
          subject: trayId,
          trayId,
          kept: false,
          line,
          until: new Date(Date.now() + UNDO_MINUTES * 60_000),
          after: Object.fromEntries(offer.plates.map((one) => [one.plate.id, 'dishing' as const])),
        });
      })
      .catch((error: unknown) => {
        if (!(error instanceof ApiError && error.status === 409))
          setRefused(t('service.next.startFailed'));
      })
      .finally(() => {
        setStarting(false);
        floor.retry();
      });
  };

  const perTrip = (plates: number) => {
    if (plates < PLATES_PER_TRIP.least || plates > PLATES_PER_TRIP.most || read.you == null) return;
    setRefused(null);
    void floor.tap({ kind: 'platesPerTrip', waiterId: read.you, plates }, {}).then((ok) => {
      if (ok) announce(t('service.next.perTripNow', { count: plates }));
    });
  };

  const choose = (held: NextHeld, choice: HeldChoice) =>
    made(
      { kind: 'choice', plateId: held.order.id, choice },
      { [held.order.id]: held.order.stage },
      t('service.floor.step.choice', {
        guest: held.guest.name ?? t('service.floor.seat', { seat: held.guest.seat }),
        choice: t(`service.choice.${choice}`),
      }),
      { subject: held.order.id, after: { [held.order.id]: held.order.stage } },
    );

  const requests: RequestPresses = {
    take: (request) => {
      setUndo(null);
      void asked.take(request);
    },
    done: (request) => {
      setUndo(null);
      void asked.done(request);
    },
    decline: (request, reason) => {
      setUndo(null);

      return asked.decline(request, reason);
    },
    close: asked.close,
    stop: asked.stop,
  };

  const trayPart = (
    <>
      {inHand != null && (
        <NextTrayInHand
          tray={inHand}
          phone={phone}
          failedCheck={failedCheck === inHand.tray.id}
          sendingBack={sendingBack}
          lead={read.floorLead}
          keptOn={keptOn}
          onSendingBack={setSendingBack}
          onStep={trayStep}
        />
      )}
      {afterTray != null && inHand == null && (
        <AfterTray
          read={read}
          tableKey={afterTray}
          phone={phone}
          keptOn={keptOn}
          onChoose={choose}
          onNext={() => {
            setAfterTray(null);
            setUndo(null);
          }}
        />
      )}
    </>
  );

  const undoStep = () => {
    if (undo == null) return;
    void floor.tap({ kind: 'undo', subject: undo.subject }, { plates: undo.after });
    setUndo(null);
    announce(t('service.floor.undone'));
  };

  const { freshness } = floor;
  const keptSteps = freshness.state === 'noConnection' ? keptRunOutSteps(floor.kept, read) : 0;
  const stripFreshness =
    freshness.state === 'noConnection'
      ? { ...freshness, waiting: floor.kept.length - keptSteps }
      : freshness;
  const refusalCard = trayRefusal != null && (
    <NextTrayRefusal line={trayRefusal} following={t('service.next.afterTrayRefusal')} />
  );
  const head = (
    <View style={styles.head}>
      <Text ref={heading} size={30} weight="bold" accessibilityRole="header">
        {t('service.next.title')}
      </Text>
      <WhoLine read={read} />
      <Strip freshness={stripFreshness} />
      {keptSteps > 0 && (
        <ServiceOfflineNotice line={t('service.next.stepsWaiting', { count: keptSteps })} />
      )}
      {moved != null && <Moved line={moved} testID="next.moved" />}
      <Offline line={answering.offline} testID="next.answerOffline" />
      <Offline line={refused} testID="next.refused" />
      {!phone && refusalCard}
      <NotSent refusals={floor.notSent} read={read} onDismiss={floor.dismissNotSent} />
      {!docked && (
        <UndoLine
          undo={undo}
          kept={undo != null && keptOn.has(undo.subject)}
          phone={phone}
          reserveSpace={!phone || trayRefusal == null}
          onUndo={undoStep}
        />
      )}
    </View>
  );

  const band = docked && undo != null && (
    <UndoBand
      line={undo.line}
      until={t('service.floor.undoUntil', { time: clock(undo.until) })}
      kept={keptOn.has(undo.subject)}
      scale={fontScale}
      room={room}
      onUndo={undoStep}
      onHeight={foot.onBand}
    />
  );

  const toastPart = toast != null && saysMoved && (
    <PageToast
      words={t('service.queue.told', { name: toast.by, table: blockName(t, toast.table) })}
      id={`${toastN}`}
      onClose={() => setToast(null)}
      bottom={tokens.spaceLg}
    />
  );

  const portrait = kind === 'tabletPortrait';
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const opened = view.asks.find((one) => askKey(one) === openAsk) ?? null;
  const stillOpen = openAskNow(openAsk, view.asks.map(askKey), phone);
  if (stillOpen !== openAsk) setOpenAsk(stillOpen);
  const openCourse =
    opened == null ? null : (read.courses.find((one) => one.course.id === opened.courseId) ?? null);
  const askPane =
    opened != null && openCourse != null ? (
      <AskOpen
        ask={opened}
        course={openCourse}
        side={side}
        two={portrait}
        refused={answering.refused}
        onAnswer={answering.answer}
      />
    ) : (
      <Text size={15} style={styles.secondary} testID="next.noAsks">
        {t('service.ask.none')}
      </Text>
    );
  const onOpenAsk = (ask: NextAsk) => {
    answering.clear();
    const key = askKey(ask);
    setOpenAsk(portrait && openAsk === key ? null : key);
  };

  const list = (
    <List
      view={view}
      read={read}
      layout={phone ? 'phone' : portrait ? 'portrait' : 'landscape'}
      openAsk={openAsk}
      askPane={askPane}
      onOpenAsk={onOpenAsk}
      movedBy={queue.follow.moved}
      phone={phone}
      withTray={!wide}
      trayPart={trayPart}
      refusalCard={phone && refusalCard}
      cards={cards}
      lines={lines}
      requests={requests}
      starting={starting}
      keptOn={keptOn}
      onStart={start}
      onPerTrip={perTrip}
      onChoose={choose}
    />
  );

  if (wide) {
    return (
      <View style={[styles.page, styles.row, { paddingTop: insets.top }]}>
        <View style={styles.left} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
          <ScrollView contentContainerStyle={styles.body} testID="next.list">
            {head}
            {list}
            {docked && foot.space}
          </ScrollView>
          {band}
        </View>
        <ScrollView style={styles.grow} contentContainerStyle={styles.body} testID="next.tray">
          {opened != null ? (
            askPane
          ) : inHand != null || afterTray != null ? (
            trayPart
          ) : (
            <Text size={15} style={styles.secondary}>
              {t('service.next.noTray')}
            </Text>
          )}
        </ScrollView>
        {toastPart}
      </View>
    );
  }

  if (phone && stillOpen != null) {
    return (
      <View style={[styles.page, { paddingTop: insets.top }]}>
        <ScrollView contentContainerStyle={[styles.body, styles.bodyPhone]} testID="next.askPage">
          <Pressable
            onPress={() => {
              answering.clear();
              setOpenAsk(null);
            }}
            accessibilityRole="button"
            style={[styles.back, { minHeight: side }]}
            testID="next.askBack"
          >
            <Text size={15} weight="semibold" style={styles.accent}>
              {t('service.next.title')}
            </Text>
          </Pressable>
          <Strip freshness={floor.freshness} />
          <Offline line={answering.offline} testID="next.askOffline" />
          {askPane}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.grow} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
        <ScrollView
          contentContainerStyle={[styles.body, phone && styles.bodyPhone]}
          keyboardShouldPersistTaps="handled"
          testID="next.list"
        >
          {head}
          {list}
          {docked && foot.space}
        </ScrollView>
        {band}
      </View>
      {toastPart}
    </View>
  );
}

function trayHasAnotherWaiter(read: FloorRead | null, trayId: string): boolean {
  return (
    read?.courses.some((course) =>
      course.trays.some((tray) => tray.id === trayId && tray.waiter?.id !== read.you),
    ) ?? false
  );
}

function WhoLine({ read }: { read: FloorRead }) {
  const { t } = useTranslation();
  const name = read.yourName ?? null;
  const sections = new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(
    read.yours.map((one) => one.name),
  );
  const line =
    name == null ? sections : sections === '' ? name : t('service.next.who', { name, sections });
  if (line === '') return null;

  return (
    <Text size={15} weight="medium" style={styles.secondary}>
      {line}
    </Text>
  );
}

function List({
  view,
  read,
  layout,
  openAsk,
  askPane,
  onOpenAsk,
  movedBy,
  phone,
  withTray,
  trayPart,
  refusalCard,
  cards,
  lines,
  requests,
  starting,
  keptOn,
  onStart,
  onPerTrip,
  onChoose,
}: {
  view: NextView;
  read: FloorRead;
  layout: 'phone' | 'portrait' | 'landscape';
  openAsk: string | null;
  askPane: React.ReactNode;
  onOpenAsk: (ask: NextAsk) => void;
  movedBy: QueueMoved | null;
  phone: boolean;
  withTray: boolean;
  trayPart: React.ReactNode;
  refusalCard: React.ReactNode;
  cards: readonly NextCard[];
  lines: Record<string, RequestLine>;
  requests: RequestPresses;
  starting: boolean;
  keptOn: ReadonlySet<string | undefined>;
  onStart: (offer: NextOffer) => void;
  onPerTrip: (plates: number) => void;
  onChoose: (held: NextHeld, choice: HeldChoice) => void;
}) {
  const { t } = useTranslation();
  const nothing = view.onSection && view.tray == null && view.offer == null;
  const runOut = view.waiting.filter((held) => held.runOut.length > 0);
  const kitchen = view.waiting.filter((held) => held.runOut.length === 0);
  const refusalBeforeTray = view.tray != null || view.given != null;
  const withRefusal = (card: React.ReactNode, atRefusal: boolean) =>
    refusalCard && atRefusal ? (
      <View style={styles.refusalAndTray}>
        {refusalCard}
        {card}
      </View>
    ) : (
      card
    );

  return (
    <View style={styles.list}>
      {!view.onSection && (
        <Text size={17} weight="semibold" testID="next.noTables">
          {read.floorLead == null
            ? t('service.floor.noSectionNoLead')
            : t('service.floor.noSection', { lead: read.floorLead })}
        </Text>
      )}
      {view.landed.map((one) => {
        const line = landedLine(t, one);

        return (
          <View
            key={line}
            style={[styles.card, styles.landed]}
            testID={`next.landed.${one.plateId}`}
          >
            <Glyph name="tick" size={18} ink={tokens.colorAccentText} />
            <Text size={16} weight="semibold" style={styles.grow}>
              {line}
            </Text>
          </View>
        );
      })}
      {view.available.map((one) => {
        const line = t('service.ask.available', { item: itemName(t, one.name) });

        return (
          <View
            key={`${one.courseId}.${one.key}`}
            style={[styles.card, styles.landed]}
            testID={`next.available.${one.key}`}
          >
            <Glyph name="tick" size={18} ink={tokens.colorAccentText} />
            <Text size={16} weight="semibold" style={styles.grow}>
              {line}
            </Text>
          </View>
        );
      })}
      {withTray && withRefusal(trayPart, view.tray != null)}
      {view.given != null && withRefusal(<GivenTray tray={view.given} />, view.tray == null)}
      {view.given != null && view.asks.length === 0 && (
        <Text size={15} style={styles.secondary} testID="next.noAsks">
          {t('service.ask.none')}
        </Text>
      )}
      {cards.map((one) => {
        if (one.kind === 'request')
          return (
            <RequestCard
              key={one.request.id}
              request={one.request}
              read={read}
              line={lines[one.request.id]}
              phone={phone}
              requests={requests}
            />
          );
        const key = askKey(one.ask);
        const open = openAsk === key;

        return (
          <AskCard
            key={key}
            ask={one.ask}
            side={phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit}
            current={open && layout !== 'phone'}
            expanded={layout === 'portrait' ? open : null}
            onOpen={onOpenAsk}
          >
            {layout === 'portrait' && open ? askPane : null}
          </AskCard>
        );
      })}
      {withRefusal(
        view.offer != null && view.onSection && (
          <Offer
            offer={view.offer}
            movedBy={movedBy?.table.key === view.offer.table.key ? movedBy.by : null}
            section={read.yours.length > 1 ? (view.offer.table.section?.name ?? null) : null}
            perTrip={view.platesPerTrip}
            phone={phone}
            starting={starting}
            waiting={keptOn.has('platesPerTrip')}
            onStart={onStart}
            onPerTrip={onPerTrip}
          />
        ),
        !refusalBeforeTray,
      )}
      {nothing && cards.length === 0 && (
        <Text size={17} weight="semibold" testID="next.nothing">
          {t('service.next.nothing')}
        </Text>
      )}
      {runOut.length > 0 && (
        <View style={styles.section} testID="next.runOutHeld">
          <View style={styles.rowCentre}>
            <Glyph name="clock" ink={tokens.colorInk} />
            <Text size={19} weight="bold" accessibilityRole="header">
              {t('service.runOut.heldTitle', { count: runOut.length })}
            </Text>
          </View>
          <Text size={14} style={styles.secondary}>
            {t('service.runOut.heldNote')}
          </Text>
          {runOut.map((held) => (
            <RunOutHeld
              key={held.order.id}
              held={held}
              phone={phone}
              waiting={keptOn.has(held.order.id)}
              onChoose={onChoose}
            />
          ))}
        </View>
      )}
      {kitchen.length > 0 && (
        <View style={styles.section}>
          <View style={styles.rowCentre}>
            <Glyph name="hourglass" ink={tokens.colorInk} />
            <Text size={19} weight="bold" accessibilityRole="header">
              {t('service.held')}
            </Text>
          </View>
          {kitchen.map((held) => (
            <View key={held.order.id} style={styles.card} testID={`next.held.${held.order.id}`}>
              <Text size={13} weight="bold" style={styles.secondary}>
                {t('service.next.kitchenSeat', {
                  table: blockName(t, held.table),
                  seat: t('service.floor.seat', { seat: held.guest.seat }),
                })}
              </Text>
              {held.guest.name != null && (
                <Text size={17} weight="semibold">
                  {held.guest.name}
                </Text>
              )}
              <FlagWords guest={held.guest} />
              <HeldLines held={held} />
              {held.order.choice === 'waitForAll' && (
                <Text size={14} style={styles.secondary}>
                  {t('service.choice.waitForAll')}
                </Text>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function itemNames(t: TFunction, names: readonly (string | null)[]): string {
  return new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(
    names.map((one) => one ?? t('service.floor.chefsChoiceInSentence')),
  );
}

/** A guest waiting for a choice on a run-out item (sc-59384): held, on no tray, with the held guest's two choices as the demo's card has them. */
function RunOutHeld({
  held,
  phone,
  waiting,
  onChoose,
}: {
  held: NextHeld;
  phone: boolean;
  waiting: boolean;
  onChoose: (held: NextHeld, choice: HeldChoice) => void;
}) {
  const { t } = useTranslation();
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const guest = held.guest.name ?? t('service.floor.seat', { seat: held.guest.seat });
  const result = heldRunOutResult(t, held, (names) => itemNames(t, names));
  const choices = runOutChoices(held);
  const lead = held.runOut.filter((_, at) => held.asked[at] !== true);
  const asked = held.runOut.filter((_, at) => held.asked[at] === true);

  return (
    <View style={styles.card} testID={`next.held.${held.order.id}`}>
      <Text size={17} weight="semibold">
        {guest}
      </Text>
      <Text size={14} style={styles.secondary}>
        {t('service.next.kitchenSeat', {
          table: blockName(t, held.table),
          seat: t('service.floor.seat', { seat: held.guest.seat }),
        })}
      </Text>
      <FlagWords guest={held.guest} />
      {waiting && <KeptStepChip word={t('service.waitingToSend')} />}
      {lead.length > 0 && (
        <View style={styles.rowCentre}>
          <Glyph name="clock" size={15} ink={tokens.colorAttentionText} />
          <Text size={15} weight="semibold" style={[styles.attention, styles.grow]}>
            {heldRunOutLine(t, lead)}
          </Text>
        </View>
      )}
      {asked.length > 0 && <AskingLine items={asked.map((one) => itemName(t, one))} />}
      {choices.length > 0 && (
        <View style={styles.segments} accessibilityRole="radiogroup">
          {choices.map((choice) => {
            const on = held.order.choice === choice;

            return (
              <Pressable
                key={choice}
                onPress={() => onChoose(held, choice)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={t('service.next.choiceFor', {
                  choice: t(`service.choice.${choice}`),
                  guest,
                })}
                style={[styles.segment, { minHeight: side }, on && styles.segmentOn]}
                testID={`next.held.${held.order.id}.${choice === 'whatsReadyNow' ? 'now' : 'wait'}`}
              >
                <Text size={15} weight={on ? 'bold' : 'semibold'} style={!on && styles.secondary}>
                  {t(`service.choice.${choice}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {result != null && (
        <Text size={14} style={styles.secondary}>
          {result}
        </Text>
      )}
    </View>
  );
}

function HeldLines({ held }: { held: NextHeld }) {
  const { t } = useTranslation();

  return (
    <>
      {held.runOut.length > 0 ? (
        <Text size={15} weight="semibold" style={styles.attention}>
          {heldRunOutLine(t, held.runOut)}
        </Text>
      ) : (
        <Text size={15}>{t('service.next.waitingFor', { items: itemNames(t, held.items) })}</Text>
      )}
      {held.readyIn != null && held.runOut.length === 0 && (
        <Text size={14} style={styles.secondary}>
          {t('service.readyIn', { minutes: held.readyIn })}
        </Text>
      )}
    </>
  );
}

function Offer({
  offer,
  movedBy,
  section,
  perTrip,
  phone,
  starting,
  waiting,
  onStart,
  onPerTrip,
}: {
  offer: NextOffer;
  movedBy: string | null;
  section: string | null;
  perTrip: number;
  phone: boolean;
  starting: boolean;
  waiting: boolean;
  onStart: (offer: NextOffer) => void;
  onPerTrip: (plates: number) => void;
}) {
  const { t } = useTranslation();
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const least = perTrip <= PLATES_PER_TRIP.least;
  const most = perTrip >= PLATES_PER_TRIP.most;
  const owed = offer.plates.filter((one) => one.owed);
  const owedSince = owed
    .map((one) => one.plate.owedAt ?? '')
    .filter((at) => at !== '')
    .sort()[0];
  const line =
    owedSince == null
      ? t('service.next.plates', { count: offer.plates.length })
      : t('service.queue.owedSince', { count: owed.length, time: clock(new Date(owedSince)) });

  return (
    <View style={[styles.card, styles.offer]} testID="next.offer">
      <View style={styles.stepper}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('service.next.perTrip')}
          accessibilityValue={{
            min: PLATES_PER_TRIP.least,
            max: PLATES_PER_TRIP.most,
            now: perTrip,
            text: String(perTrip),
          }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            onPerTrip(e.nativeEvent.actionName === 'increment' ? perTrip + 1 : perTrip - 1)
          }
          style={styles.stepLabel}
        >
          <Text size={15} weight="semibold">
            {t('service.next.perTrip')}
          </Text>
          <Waiting on={waiting} />
        </View>
        <View style={styles.rowCentre}>
          <Step side={side} plus={false} off={least} onPress={() => onPerTrip(perTrip - 1)} />
          <Text size={20} weight="bold" style={styles.stepNumber} accessible={false}>
            {String(perTrip)}
          </Text>
          <Step side={side} plus off={most} onPress={() => onPerTrip(perTrip + 1)} />
        </View>
      </View>
      <View style={styles.kickerRow}>
        <Text size={13} weight="bold" style={styles.secondary}>
          {t('service.next.nextTray')}
        </Text>
        {owed.length > 0 && <TagPill kind="owed" label={t('service.queue.owedTag')} />}
      </View>
      <Text size={28} weight="bold" accessibilityRole="header">
        {blockName(t, offer.table)}
      </Text>
      {movedBy != null && (
        <View style={styles.movedUp} testID="next.movedUp">
          <QueueGlyph paths={MOVED_UP_PATHS} ink={tokens.colorAccentText} side={15} />
          <Text size={15} weight="semibold" style={styles.accent}>
            {t('service.queue.movedBy', { name: movedBy })}
          </Text>
        </View>
      )}
      <Text size={15} style={styles.secondary}>
        {section == null ? line : t('service.queue.inSection', { section, line })}
      </Text>
      {offer.plates.map((one) => (
        <View key={one.plate.id} style={styles.offerPlate}>
          <Who plate={one}>
            <Text size={14} style={styles.secondary}>
              {dishOf(t, one)}
            </Text>
          </Who>
        </View>
      ))}
      <PrimaryButton
        label={t('service.next.start')}
        onPress={() => {
          if (!starting) onStart(offer);
        }}
        testID="next.start"
      />
    </View>
  );
}

function Step({
  side,
  plus,
  off,
  onPress,
}: {
  side: number;
  plus: boolean;
  off: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={t(plus ? 'service.next.perTripMore' : 'service.next.perTripFewer')}
      style={({ pressed }) => [
        styles.step,
        { width: side, height: side },
        off && styles.stepOff,
        pressed && styles.pressed,
      ]}
      testID={`next.perTrip.${plus ? 'plus' : 'minus'}`}
    >
      <Glyph name={plus ? 'plus' : 'minus'} ink={off ? tokens.colorInkTertiary : tokens.colorInk} />
    </Pressable>
  );
}

function AfterTray({
  read,
  tableKey,
  phone,
  keptOn,
  onChoose,
  onNext,
}: {
  read: FloorRead;
  tableKey: string;
  phone: boolean;
  keptOn: ReadonlySet<string | undefined>;
  onChoose: (held: NextHeld, choice: HeldChoice) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const table = read.courses[0]?.tables.find((one) => one.key === tableKey);
  if (table == null) return null;
  const held = heldGuests(read, [table]);
  const name = blockName(t, table);

  return (
    <View style={[styles.card, styles.offer]} testID="next.afterTray">
      <Text size={13} weight="bold" style={styles.secondary}>
        {t('service.next.heldKicker', { table: name })}
      </Text>
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('service.next.stillWaiting', { table: name })}
      </Text>
      {held.map((one) => {
        const guest = one.guest.name ?? t('service.floor.seat', { seat: one.guest.seat });

        return (
          <View key={one.order.id} style={styles.offerPlate}>
            <View style={styles.who}>
              <Text size={17} weight="semibold">
                {one.guest.name == null
                  ? guest
                  : t('service.next.seatName', {
                      seat: t('service.floor.seat', { seat: one.guest.seat }),
                      name: one.guest.name,
                    })}
              </Text>
              <FlagWords guest={one.guest} />
              <HeldLines held={one} />
            </View>
            <View style={styles.choices}>
              {one.anyReady && (
                <SecondaryButton
                  label={t('service.choice.whatsReadyNow')}
                  paired={phone}
                  onPress={() => onChoose(one, 'whatsReadyNow')}
                  accessibilityLabel={t('service.next.choiceFor', {
                    choice: t('service.choice.whatsReadyNow'),
                    guest,
                  })}
                  testID={`next.held.${one.order.id}.now`}
                />
              )}
              <SecondaryButton
                label={t('service.choice.waitForAll')}
                paired={phone}
                onPress={() => onChoose(one, 'waitForAll')}
                accessibilityLabel={t('service.next.choiceFor', {
                  choice: t('service.choice.waitForAll'),
                  guest,
                })}
                testID={`next.held.${one.order.id}.wait`}
              />
            </View>
            {one.runOut.length === 0 ? (
              <Waiting on={keptOn.has(one.order.id)} />
            ) : (
              keptOn.has(one.order.id) && <KeptStepChip word={t('service.waitingToSend')} />
            )}
          </View>
        );
      })}
      <PrimaryButton label={t('service.next.nextTray')} onPress={onNext} testID="next.nextTray" />
    </View>
  );
}

interface RequestPresses {
  take: (request: GuestRequestRead) => void;
  done: (request: GuestRequestRead) => void;
  decline: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  close: (id: string) => void;
  stop: (
    stop: 'words' | 'actions' | 'notice',
    id: string,
  ) => (node: ScreenReaderTarget | null) => void;
}

function RequestCard({
  request,
  read,
  line,
  phone,
  requests,
}: {
  request: GuestRequestRead;
  read: FloorRead;
  line: RequestLine | undefined;
  phone: boolean;
  requests: RequestPresses;
}) {
  const { t } = useTranslation();
  const table = read.courses[0]?.tables.find((one) => one.key === request.table);
  const tableName = table == null ? request.table : blockName(t, table);
  const where =
    request.seat == null
      ? tableName
      : t('service.next.requestSeat', { table: tableName, seat: request.seat });
  const refusal = refusalWords(t, request, line, dateLocale());
  const { closed } = request;
  const close = t('service.room.close');

  return (
    <View style={styles.card} testID={`next.request.${request.id}`}>
      <View style={styles.rowCentre}>
        <Glyph name="request" size={16} ink={tokens.colorInk} />
        <Text size={13} weight="bold" style={styles.secondary}>
          {t('service.next.request', { where })}
        </Text>
      </View>
      <Text ref={requests.stop('words', request.id)} size={17} weight="semibold">
        {request.words}
      </Text>
      {closed == null ? (
        <OpenRequest request={request} line={line} refusal={refusal} requests={requests} />
      ) : (
        <NextRequestClosed
          notice={refusal ?? ''}
          done={closed.outcome === 'done'}
          outcome={t(`service.floor.requests.outcomes.${closed.outcome}`)}
          reason={
            closed.reason == null
              ? null
              : t('service.floor.requests.reasonLine', { reason: closed.reason })
          }
          close={{
            label: close,
            name: t('service.next.choiceFor', { choice: close, guest: request.words }),
          }}
          phone={phone}
          noticeRef={requests.stop('notice', request.id)}
          onClose={() => requests.close(request.id)}
          testID={`next.closed.${request.id}`}
        />
      )}
    </View>
  );
}

function OpenRequest({
  request,
  line,
  refusal,
  requests,
}: {
  request: GuestRequestRead;
  line: RequestLine | undefined;
  refusal: string | null;
  requests: RequestPresses;
}) {
  const { t } = useTranslation();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [wrong, setWrong, wrongAttempt] = useFieldRefusal(false);
  const mine = request.takenBy?.you === true;
  const opened = clock(new Date(request.openedAt));
  const actions = cardActions(request, line);
  const press = mine ? 'done' : 'take';
  const actionsRef = requests.stop('actions', request.id);

  return (
    <>
      <Text size={14} style={styles.secondary}>
        {mine
          ? t('service.next.yours', { time: opened })
          : t('service.next.nobodyYet', { time: opened })}
      </Text>
      {refusal != null && (
        <View accessibilityRole="alert" style={styles.notice}>
          <Glyph name="warn" ink={tokens.colorAttentionText} />
          <Text size={15} weight="semibold" style={styles.grow}>
            {refusal}
          </Text>
        </View>
      )}
      {declining ? (
        <View ref={actionsRef} collapsable={false} style={styles.section}>
          <Field
            label={t('service.floor.requests.reason')}
            error={wrong ? t('service.floor.requests.sayWhy') : null}
            errorAttempt={wrongAttempt}
          >
            <TextField
              accessibilityLabel={t('service.floor.requests.reason')}
              value={reason}
              onChangeText={(typed) => {
                const next = typedWithin(reason, typed, DECLINE_REASON_MAX);
                setReason(next);
                if (next.trim() !== '') setWrong(false);
              }}
              wrong={wrong}
              testID={`next.reason.${request.id}`}
            />
          </Field>
          <View style={styles.choices}>
            <QuietButton
              label={t('service.floor.requests.keep')}
              onPress={() => {
                setDeclining(false);
                setReason('');
                setWrong(false);
              }}
              testID={`next.keepRequest.${request.id}`}
            />
            <PrimaryButton
              label={t('service.floor.requests.declineSend')}
              onPress={() => {
                void requests.decline(request, reason).then((answer) => {
                  if (answer === 'blank') setWrong(true);
                  if (answer === 'closed') setDeclining(false);
                });
              }}
              testID={`next.declineSend.${request.id}`}
            />
          </View>
        </View>
      ) : (
        <View ref={actionsRef} collapsable={false} style={styles.choices}>
          {actions.includes(press) && (
            <PrimaryButton
              label={t(`service.floor.requests.${press}`)}
              paired
              onPress={() => requests[press](request)}
              testID={`next.request.${request.id}.${press}`}
            />
          )}
          {actions.includes('decline') && (
            <SecondaryButton
              label={t('service.floor.requests.decline')}
              paired
              onPress={() => setDeclining(true)}
              testID={`next.request.${request.id}.decline`}
            />
          )}
        </View>
      )}
    </>
  );
}

/** A tray a lead gave while another is in hand (sc-34107): next after it, named with who gave it, read out politely. */
function GivenTray({ tray }: { tray: NextTray }) {
  const { t } = useTranslation();
  const table = blockName(t, tray.table);

  return (
    <View style={styles.card} testID="next.given">
      <Text size={13} weight="bold" style={styles.secondary}>
        {t('service.next.givenYou')}
      </Text>
      <Text size={20} weight="bold" accessibilityRole="header">
        {t('service.next.trayTitle', { table, count: tray.plates.length })}
      </Text>
      {tray.tray.given?.by != null && (
        <ReadOut words={t('service.next.givenLine', { table, lead: tray.tray.given.by.name })}>
          <Text size={15} weight="semibold">
            {t('service.next.givenLine', { table, lead: tray.tray.given.by.name })}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  centred: { alignItems: 'center', justifyContent: 'center', gap: tokens.spaceMd },
  row: { flexDirection: 'row' },
  left: { width: 440, flexGrow: 0, borderRightWidth: 1, borderRightColor: tokens.colorBorder },
  grow: { flex: 1, minWidth: 0 },
  body: { padding: tokens.space3xl, gap: tokens.spaceXl, paddingBottom: tokens.space6xl },
  bodyPhone: { paddingHorizontal: tokens.spaceXl },
  head: { gap: tokens.spaceXs },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, flexWrap: 'wrap' },
  movedUp: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  back: { alignSelf: 'flex-start', justifyContent: 'center' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  list: { gap: tokens.spaceLg },
  refusalAndTray: { gap: tokens.spaceMd },
  section: { gap: tokens.spaceSm },
  rowCentre: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  card: {
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    gap: tokens.spaceSm,
  },
  offer: { gap: tokens.spaceSm },
  landed: { flexDirection: 'row', alignItems: 'center', backgroundColor: tokens.colorAccentTint },
  attention: { color: tokens.colorAttentionText },
  segments: {
    flexDirection: 'row',
    padding: tokens.spaceHair,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    gap: tokens.spaceHair,
  },
  segment: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceSm,
    borderRadius: tokens.radiusInset - 2,
  },
  segmentOn: { backgroundColor: tokens.colorCard },
  offerPlate: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  who: { gap: tokens.spaceXxs },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
    paddingBottom: tokens.spaceSm,
  },
  stepLabel: { flex: 1, minWidth: 120 },
  stepNumber: { minWidth: 28, textAlign: 'center' },
  step: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  stepOff: { borderStyle: 'dashed', backgroundColor: tokens.colorInset },
  pressed: { opacity: tokens.opacityPressed },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
});

function askKey(ask: NextAsk): string {
  return `${ask.courseId}|${ask.table.key}|${ask.item.key}`;
}
