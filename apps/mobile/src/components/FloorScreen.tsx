import type { FloorTapStep } from '@soirely/api-client';
import {
  type FloorGroup,
  type FloorGuest,
  type FloorRead,
  type FloorReversed,
  type FloorTable,
  type FloorWord,
  type GuestRequestRead,
  type RequestForm,
  EMPTY_REQUEST_FORM,
  type Freshness,
  type HeldChoice,
  type PlateStage,
  type QueueMoved,
  type SentBackReason,
  type ServiceAskRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  type ServiceOrderRead,
  type ServicePlateRead,
  type TapRefusal,
  HELD_CHOICES,
  SENT_BACK_REASONS,
  askedAbout,
  UNDO_MINUTES,
  floorGroups,
  floorTables,
  freshnessKey,
  showsStrip,
  orderWaits,
  owesSentBack,
  refusalKey,
  roomCourse,
  movedTo,
  sectionsMoved,
  stageLeftBy,
  undoStanding,
  listFormat,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { dateLocale } from '../i18n/index.ts';
import { blockName } from '../kit/blockName.ts';
import { flagWords } from '../kit/flagWords.ts';
import {
  type RequestLine,
  headerWords,
  heldItem,
  onItWords,
  withoutNotClosed,
} from '../kit/floorRequestWords.ts';
import { scrollInsets } from '../kit/keyboard.ts';
import { type QuickWords } from '../kit/quickWords.ts';
import { ownAnswer, seatShowsChoices } from '../kit/askWords.ts';
import { itemName } from '../kit/goingWords.ts';
import { heldRunOutLine } from '../kit/runOutWords.ts';
import { floorTitle } from '../kit/serviceTabs.ts';
import { type RequestClosing, useFloor } from '../kit/useFloor.ts';
import { useQueueFollow } from '../kit/useQueueFollow.ts';
import { FLAG_GAP, FLAG_MARK, flagRoom } from '../layout/sheetFlag.ts';
import { capInDisc } from '../layout/textSize.ts';
import { undoDocks } from '../layout/undoBand.ts';
import { useLayout } from '../layout/useLayout.ts';
import { type AnswerPress, AskChoices, AskingLine, Refused, useAnswer } from './AskAtTable.tsx';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { AddRequestForm, RequestsPart } from './FloorRequests.tsx';
import { undoSaid } from './floorUndoSaid.ts';
import { Glyph } from './Glyph.tsx';
import { MOVED_UP_PATHS, QueueGlyph } from './QueueParts.tsx';
import { LIFT, useKeysCover } from './keyboardWatch.ts';
import { useReadOut } from './ReadOut.tsx';
import { ScreenScroll, useScreenScrollView } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { SHEET_GRABBER_STRIP, Sheet, SheetActions, SheetScrollView } from './Sheet.tsx';
import { StatusChip } from './StatusChip.tsx';
import { Text } from './Text.tsx';
import { GrownWords } from './Title.tsx';
import { UndoBand, useBandFoot } from './UndoBand.tsx';
import { useSystemBack } from './useSystemBack.ts';

export type Shape = 'clock' | 'ring' | 'dot' | 'hatched' | 'dashed' | 'grey' | 'filled';

export const SHAPE_OF_WORD: Record<FloorWord, Shape> = {
  behind: 'clock',
  toServe: 'ring',
  onATray: 'dot',
  waitingOnTheKitchen: 'hatched',
  notHereYet: 'dashed',
  notFiredYet: 'grey',
  served: 'filled',
};

export const SHAPE_OF_STAGE: Record<PlateStage, Shape> = {
  toServe: 'ring',
  dishing: 'dot',
  checked: 'dot',
  onItsWay: 'dot',
  served: 'filled',
};

const SAID_UNREAD = {
  loading: 'service.floor.title',
  failed: 'service.floor.loadFailed',
  refused: 'service.floor.refused.title',
} as const;

interface SendingBack {
  plate: ServicePlateRead;
  guest: string;
  table: string;
  reason: SentBackReason | null;
}

type SendBackPress = (plate: ServicePlateRead, guest: string, opener: ViewInstance | null) => void;

interface Undoable {
  subject: string;
  /** The step's kept tap: refused or dropped, it takes the Undo with it (sc-126043). */
  tapKey: string;
  stage: PlateStage;
  line: string;
  until: Date;
  reverses: FloorReversed;
}

const SEAT_DISC = 36;
const SEAT_NUMBER = 15;
const OWED_RULE = 2;
const OWED_INSET = tokens.spaceMd + OWED_RULE;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export function clock(at: Date): string {
  return new Intl.DateTimeFormat(dateLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

export function seatName(t: TFunction, guest: ServiceGuestRead): string {
  return guest.name ?? t('service.floor.seat', { seat: guest.seat });
}

export function itemsOf(plate: ServicePlateRead, t: TFunction): string {
  return plate.items.map((one) => one.name ?? t('service.floor.chefsChoice')).join(', ');
}

function itemsInSentence(plate: ServicePlateRead, t: TFunction): string {
  return listFormat(dateLocale(), { type: 'conjunction' }).format(
    plate.items.map((one) => one.name ?? t('service.floor.chefsChoiceInSentence')),
  );
}

function tableName(t: TFunction, table: FloorTable): string {
  return blockName(t, table);
}

function listLine(t: TFunction, read: FloorRead): string {
  const course = roomCourse(read)?.course.name;

  return course == null ? read.event : t('service.floor.listLine', { event: read.event, course });
}

type SectionRef = { id: string; name: string };

export type SectionRefs = readonly SectionRef[];

/** The moved waiter's one line (sc-3918, sc-36034): the section Team added, as well as the one they kept; else where they are now; null on none. */
export function movedLine(
  t: TFunction,
  was: readonly SectionRef[],
  now: readonly SectionRef[],
): string | null {
  const to = movedTo(was, now);
  if (to?.asWellAs != null)
    return t('service.floor.movedAsWell', { section: to.to.name, also: to.asWellAs.name });
  if (now.length === 0) return null;
  const section = new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(
    to == null ? now.map((one) => one.name) : [to.to.name],
  );

  return t('service.floor.moved', { section });
}

function noSectionLine(t: TFunction, lead: string | null): string {
  return lead == null ? t('service.floor.noSectionNoLead') : t('service.floor.noSection', { lead });
}

export function wordSaid(t: TFunction, table: FloorTable): string {
  const word = t(`service.floor.word.${table.word}`, { count: table.wait ?? 0 });

  return table.earlierCourse == null
    ? word
    : t('service.floor.earlier', { course: table.earlierCourse, word });
}

/** Floor (sc-4021): every table, yours first, each in the plan's word; a table opens to its seats, where a held guest's choice and a plate sent back are made. */
export function FloorScreen({
  eventId,
  onBack,
  from = null,
  onRead,
  onTitle,
  blank = false,
  saysMoved = true,
  opens = null,
}: {
  eventId: string;
  onBack: () => void;
  /** The way in it opened from (sc-98893): its ‹ names Overview or Your night. */
  from?: 'overview' | 'night' | null;
  /** Whether the read grants service.manage, which adds Service to the tabs (sc-4009), the event's name, and whether the person is on a section, who opens on Next (sc-1361). */
  onRead?: (manage: boolean, event: string, onSection: boolean) => void;
  /** The title at its top: Floor, or the table open in front of it; none until the floor is read (sc-110934). */
  onTitle?: (title: string | null) => void;
  /** Draws nothing but a failed or refused read, so a service opened on Service never shows Floor first (sc-114856). */
  blank?: boolean;
  /** Whether the moved line is said here; Next says it while Next is the tab showing (sc-1361). */
  saysMoved?: boolean;
  /** A table to open, as an alert's Go to table on Service asks (sc-34107); `at` tells one press from the next. */
  opens?: { key: string; at: number } | null;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const kind = useLayout().kind;
  const phone = kind === 'phone';
  const wide = kind === 'tabletLandscape';
  const { fontScale } = useWindowDimensions();
  const undoDocked = undoDocks(fontScale);
  const [room, setRoom] = useState(0);
  const foot = useBandFoot();
  const floor = useFloor(eventId);
  const answering = useAnswer(eventId, floor.freshness, floor.retry);
  const movedUp = useQueueFollow(eventId).follow.moved;
  const [open, setOpen] = useState<string | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  if (opens != null && opens.at !== opened) {
    setOpened(opens.at);
    setOpen(opens.key);
  }
  const [sending, setSending] = useState<SendingBack | null>(null);
  const [offered, setOffered] = useState<Undoable | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [addDraft, setAddDraft] = useState<RequestForm>(EMPTY_REQUEST_FORM);
  const [addQuick, setAddQuick] = useState<QuickWords>(null);
  const quickAsked = useRef(0);
  const [requestLines, setRequestLines] = useState<Record<string, RequestLine>>({});
  const requestsSeen = useRef<Set<string> | null>(null);
  const requestsOpener = useRef<ViewInstance | null>(null);
  const [undoHeard, setUndoHeard] = useState<Undoable | null>(null);
  const yoursWas = useRef<SectionRefs | null>(null);
  const says = useRef(saysMoved);
  useEffect(() => {
    says.current = saysMoved;
  }, [saysMoved]);
  const openerRef = useRef<ViewInstance | null>(null);
  const headingRef = useRef<ViewInstance | null>(null);

  useReadOut(heard);
  useReadOut(answering.heard);

  function showTable(key: string | null): void {
    setOpen(key);
    setRequestLines((was) => withoutNotClosed(was));
  }

  useSystemBack(!wide && open != null, () => showTable(null));
  useSystemBack(wide && adding != null, () => setAdding(null));

  // The sheet hands focus back itself; the docked panel is not a sheet.
  const docked = wide && adding != null;
  const wasDocked = useRef(docked);
  const closedByPick = useRef(false);
  useEffect(() => {
    if (wasDocked.current && !docked && !closedByPick.current && adding == null)
      moveScreenReaderFocus(requestsOpener.current);
    wasDocked.current = docked;
    closedByPick.current = false;
  }, [docked, adding]);

  const undo = undoStanding(offered, floor.unsaved);
  const read = floor.seen.kind === 'shown' ? floor.seen.floor : null;
  const manage = read?.manage;
  const eventName = read?.event;
  const onSection = read == null ? null : read.yours.length > 0;

  useEffect(() => {
    if (manage != null && eventName != null && onSection != null)
      onRead?.(manage, eventName, onSection);
  }, [manage, eventName, onSection, onRead]);

  const openTable =
    read == null || open == null ? undefined : floorTables(read).find((one) => one.key === open);
  const topTitle = floorTitle(
    { read: read != null, wide, table: openTable == null ? null : tableName(t, openTable) },
    t('service.floor.title'),
  );

  useEffect(() => onTitle?.(topTitle), [topTitle, onTitle]);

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
    // Left on none, the no-tables line stands in Yours' place; it is only said here.
    if (line != null) {
      if (says.current) setHeard(line);
    } else if (!read.manage) setHeard(noSectionLine(t, read.floorLead));
  }, [read, t]);

  // A kept Undo names its plate in the body.
  const keptOn = new Set(
    floor.kept.flatMap((tap) => [tap.path.split('/')[2], tap.body.subject as string | undefined]),
  );

  // Said once when the step is made; a later flush of its kept tap does not say it again.
  if (undo !== undoHeard) {
    setUndoHeard(undo);
    if (undo != null) {
      const kept = keptOn.has(undo.subject);
      setHeard(undoSaid(t, undo.line, clock(undo.until), kept));
    }
  }

  useEffect(() => {
    if (read == null) return;
    const was = requestsSeen.current;
    const now = read.requests ?? [];
    requestsSeen.current = new Set(now.map((one) => one.id));
    if (was == null) return;
    const fresh = now.find((one) => !was.has(one.id));
    const table =
      fresh == null ? undefined : floorTables(read).find((one) => one.key === fresh.table);
    if (fresh != null && table != null)
      setHeard(
        t('service.floor.requests.added', { table: tableName(t, table), words: fresh.words }),
      );
  }, [read, t]);

  useEffect(() => {
    if (undo == null) return;
    const left = undo.until.getTime() - Date.now();
    const timer = setTimeout(() => setOffered(null), Math.max(0, left));

    return () => clearTimeout(timer);
  }, [undo]);

  if (blank && floor.seen.kind !== 'failed' && floor.seen.kind !== 'refused')
    return <View style={styles.page} />;

  if (floor.seen.kind !== 'shown' || read == null) {
    const unread = floor.seen.kind === 'shown' ? 'loading' : floor.seen.kind;

    return (
      <View style={[styles.page, styles.centred, { paddingTop: insets.top }]}>
        <Text size={16} weight="medium">
          {t(SAID_UNREAD[unread])}
        </Text>
        {unread === 'refused' && (
          <>
            <Text size={15} weight="medium" style={styles.secondary}>
              {t('service.floor.refused.line')}
            </Text>
            <SecondaryButton
              label={t('service.floor.listBack')}
              onPress={onBack}
              testID="floor.refused.back"
            />
          </>
        )}
        {unread === 'failed' && (
          <SecondaryButton
            label={t('service.floor.tryAgain')}
            onPress={floor.retry}
            testID="floor.retry"
          />
        )}
      </View>
    );
  }

  const groups = floorGroups(read, dateLocale());
  const tables = groups.flatMap((g) => (g.kind === 'noSection' ? [] : g.tables));
  const shown = tables.find((one) => one.key === open) ?? (wide ? tables[0] : undefined) ?? null;
  const inFront = !wide && open != null && shown != null;
  const addingTable = tables.find((one) => one.key === adding) ?? null;
  const backLabel =
    from == null
      ? t('service.floor.listBack')
      : from === 'overview'
        ? t('eventNav.overview')
        : t('myNight.title');
  const pad = phone ? tokens.spaceXl : 28;

  const addForm =
    adding != null && addingTable != null ? (
      <AddRequestForm
        read={read}
        table={addingTable}
        tableName={tableName(t, addingTable)}
        phone={phone}
        docked={wide}
        offline={requestLines.add != null}
        loadPlates={() => floor.plateOptions(addingTable.key)}
        form={addDraft}
        onForm={setAddDraft}
        quick={addQuick}
        onCancel={() => setAdding(null)}
        onSend={async (form) => {
          const answer = await floor.addRequest(addingTable.key, form);
          setRequestLines(({ add: _, ...rest }) =>
            answer.kind === 'offline' ? { ...rest, add: 'offline' } : rest,
          );
          if (answer.kind === 'added') setAdding(null);

          return answer;
        }}
      />
    ) : null;

  const undoStep = () => {
    if (undo == null) return;
    void floor.tap(
      { kind: 'undo', subject: undo.subject, reverses: undo.reverses },
      { plates: { [undo.subject]: undo.stage } },
    );
    setOffered(null);
    setHeard(t('service.floor.undone'));
  };

  const undoLine = !undoDocked && (
    <UndoLine
      undo={undo}
      kept={undo != null && keptOn.has(undo.subject)}
      phone={phone}
      onUndo={undoStep}
    />
  );

  const inPane = wide && shown != null;
  const footSpace = undoDocked && foot.space;
  const band = undoDocked && undo != null && (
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

  const made = (
    step: FloorTapStep,
    plate: ServicePlateRead,
    line: string,
    reverses: FloorReversed,
  ) => {
    const expected = { plates: { [plate.id]: plate.stage } };
    void floor.tap(step, expected).then((tapKey) => {
      if (tapKey == null) return;
      setOffered({
        subject: plate.id,
        tapKey,
        reverses,
        stage: stageLeftBy(plate, reverses),
        line,
        until: new Date(Date.now() + UNDO_MINUTES * 60_000),
      });
    });
  };

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View
        style={styles.grow}
        onLayout={(e) => {
          if (!inPane) setRoom(e.nativeEvent.layout.height);
        }}
      >
        <View style={styles.row}>
          {!inFront && (
            <ScrollView
              style={wide ? styles.listPane : styles.grow}
              contentContainerStyle={[styles.body, { paddingHorizontal: wide ? 20 : pad }]}
              testID="floor.list"
            >
              <Pressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel={backLabel}
                style={styles.back}
                testID="floor.back"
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
              <View style={styles.header}>
                <Text size={wide ? 28 : 30} weight="bold" accessibilityRole="header">
                  {t('service.floor.title')}
                </Text>
                <Text size={15} weight="medium" style={styles.secondary}>
                  {listLine(t, read)}
                </Text>
                <Strip freshness={floor.freshness} />
              </View>
              {moved != null && <Moved line={moved} testID="floor.moved" />}
              <NotSent refusals={floor.notSent} read={read} onDismiss={floor.dismissNotSent} />
              {!wide && undoLine}
              {groups.map((group) => (
                <Group
                  key={group.kind === 'yours' ? group.section.id : group.kind}
                  group={group}
                  movedUp={movedUp}
                  current={wide ? (shown?.key ?? null) : null}
                  phone={phone}
                  onOpen={(key) => {
                    if (adding != null && adding !== key) {
                      closedByPick.current = true;
                      setAdding(null);
                    }
                    showTable(key);
                  }}
                />
              ))}
              {!inPane && footSpace}
            </ScrollView>
          )}
          {(wide || inFront) && shown != null && (
            <TablePane
              pad={pad}
              foot={footSpace}
              band={inPane && band}
              onRoom={(height) => {
                if (inPane) setRoom(height);
              }}
            >
              <TableView
                read={read}
                table={shown}
                wide={wide}
                phone={phone}
                freshness={floor.freshness}
                keptOn={keptOn}
                notSent={
                  <NotSent refusals={floor.notSent} read={read} onDismiss={floor.dismissNotSent} />
                }
                undoLine={undoLine}
                answerRefused={answering.refused}
                onAnswer={answering.answer}
                onClose={() => showTable(null)}
                onChoose={(order, guest, choice) =>
                  made(
                    { kind: 'choice', plateId: order.id, choice },
                    order,
                    t('service.floor.step.choice', {
                      guest,
                      choice: t(`service.choice.${choice}`),
                    }),
                    { kind: 'choice', was: order.choice },
                  )
                }
                headingRef={headingRef}
                requestLines={requestLines}
                addRef={requestsOpener}
                onAddRequest={() => {
                  setRequestLines(({ add: _, ...rest }) => rest);
                  setAddDraft(EMPTY_REQUEST_FORM);
                  setAddQuick(null);
                  const asked = ++quickAsked.current;
                  void floor.quickWords().then((words) => {
                    if (asked === quickAsked.current) setAddQuick(words);
                  });
                  setAdding(shown.key);
                }}
                onTakeRequest={(request) => {
                  void floor.takeRequest(request.id).then((answer) => {
                    setRequestLines(({ [request.id]: _, ...rest }) =>
                      answer === 'taken' ? rest : { ...rest, [request.id]: answer },
                    );
                  });
                }}
                onDoneRequest={(request) => {
                  void floor.finishRequest(request.id).then((answer) => {
                    setRequestLines(({ [request.id]: _, ...rest }) =>
                      closedLines(rest, request.id, answer),
                    );
                  });
                }}
                onDeclineRequest={async (request, reason) => {
                  const answer = await floor.declineRequest(request.id, reason);
                  setRequestLines(({ [request.id]: _, ...rest }) =>
                    closedLines(rest, request.id, answer),
                  );

                  return answer;
                }}
                onRequestRefused={(request, line) =>
                  setRequestLines((was) => ({ ...was, [request.id]: line }))
                }
                onSendBack={(plate, guest, opener) => {
                  openerRef.current = opener;
                  setSending({ plate, guest, table: tableName(t, shown), reason: null });
                }}
              />
            </TablePane>
          )}
          {wide && addForm != null && (
            <View style={styles.docked} testID="floor.requests.docked">
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.dockedBody}
              >
                {addForm}
              </ScrollView>
            </View>
          )}
        </View>
        {!inPane && band}
      </View>
      <Sheet
        open={sending != null}
        onClose={() => setSending(null)}
        scrimLabel={t('service.floor.cancel')}
        opener={openerRef}
        testID="floor.sheet"
      >
        {sending != null && (
          <SendBackSheet
            sending={sending}
            lead={read.floorLead}
            phone={phone}
            onPick={(reason) => setSending({ ...sending, reason })}
            onCancel={() => setSending(null)}
            onSend={(reason) => {
              made(
                { kind: 'sendBack', plateId: sending.plate.id, reason },
                sending.plate,
                t('service.floor.step.sentBack', {
                  guest: sending.guest,
                  items: itemsInSentence(sending.plate, t),
                  reason: t(`service.sentBack.${reason}`),
                }),
                { kind: 'sendBack', was: sending.plate.owedReason },
              );
              openerRef.current = headingRef.current;
              setSending(null);
            }}
          />
        )}
      </Sheet>
      <Sheet
        open={!wide && adding != null}
        onClose={() => setAdding(null)}
        scrimLabel={t('service.floor.cancel')}
        opener={requestsOpener}
        testID="floor.requests.sheet"
      >
        {!wide && addForm != null && (
          <SheetScrollView
            holdsHeading
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetBody}
          >
            {addForm}
          </SheetScrollView>
        )}
      </Sheet>
    </View>
  );
}

/** The table's scroll, padded by what the keys cover as measured in the window, with the scroll context a lift group rests above the keys by. */
function TablePane({
  pad,
  foot,
  band,
  onRoom,
  children,
}: {
  pad: number;
  /** Room at the scroll's foot for the tallest Undo band shown (sc-126439). */
  foot: React.ReactNode;
  /** The Undo band at the pane's foot, when the table pane is the one it acts on. */
  band: React.ReactNode;
  onRoom: (height: number) => void;
  children: React.ReactNode;
}) {
  const { screenScroll, scrollProps, heldStyle, contentSized } = useScreenScrollView();
  const pane = useRef<ViewInstance>(null);
  const { cover, measure } = useKeysCover(pane, screenScroll.origin);

  return (
    <ScreenScroll.Provider value={screenScroll}>
      <View
        ref={pane}
        onLayout={(e) => {
          measure();
          onRoom(e.nativeEvent.layout.height);
        }}
        style={[styles.grow, { paddingBottom: LIFT.avoid != null ? cover : 0 }]}
      >
        <ScrollView
          {...scrollProps}
          contentContainerStyle={[styles.body, { paddingHorizontal: pad }, heldStyle]}
          onContentSizeChange={(_width, height) => contentSized(height)}
          keyboardShouldPersistTaps="handled"
          {...scrollInsets(LIFT, false)}
          testID="floor.table"
        >
          {children}
          {foot}
        </ScrollView>
        {band}
      </View>
    </ScreenScroll.Provider>
  );
}

/** "You're on {section} now.", when the lead moves this person's sections (sc-4021, sc-1361). */
export function Moved({ line, testID }: { line: string; testID: string }) {
  return (
    <View style={styles.moved} testID={testID}>
      <Glyph name="person" size={18} ink={tokens.colorAccentText} />
      <Text size={15} weight="semibold" style={styles.grow}>
        {line}
      </Text>
    </View>
  );
}

/** sc-4028's strip, shared by every tab inside the service. `marksNotStarted`: Service's strip draws Not started yet with the warning mark, as the room's demo does (sc-4026); Floor's has none. */
export function Strip({
  freshness,
  marksNotStarted = false,
}: {
  freshness: Freshness;
  marksNotStarted?: boolean;
}) {
  const { t } = useTranslation();
  if (!showsStrip(freshness)) return null;
  const count = freshness.state === 'noConnection' ? freshness.waiting : 0;

  return (
    <View style={styles.strip} testID="floor.strip">
      {freshness.state === 'connected' && <View style={styles.live} {...hidden} />}
      {freshness.state === 'noConnection' && (
        <Glyph name="wifiOff" size={16} ink={tokens.colorInk} />
      )}
      {marksNotStarted && freshness.state === 'notStarted' && (
        <Glyph name="warn" size={16} ink={tokens.colorInk} />
      )}
      <Text
        size={14}
        weight={freshness.state === 'connected' ? 'medium' : 'semibold'}
        style={styles.grow}
      >
        {t(freshnessKey(freshness), {
          time: freshness.state === 'notStarted' ? '' : clock(freshness.asOf),
          count,
        })}
      </Text>
    </View>
  );
}

export function NotSent({
  refusals,
  read,
  onDismiss,
}: {
  refusals: TapRefusal[];
  read: FloorRead;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  if (refusals.length === 0) return null;
  const guests = read.courses.flatMap((c) => c.tables.flatMap((table) => table.guests));
  const who = (id: string) => {
    const guest = guests.find((one) => one.id === id);

    return guest == null ? '' : seatName(t, guest);
  };

  return (
    <View style={styles.notSent} accessibilityRole="alert" testID="floor.notSent">
      <View style={styles.notSentHead}>
        <Glyph name="undo" size={18} ink={tokens.colorInk} />
        <Text size={15} weight="bold" style={styles.grow}>
          {t('service.notSent.heading')}
        </Text>
      </View>
      {refusals.map((refusal, i) => {
        const key = refusalKey(refusal);
        const line =
          key == null
            ? refusal.kind === 'other'
              ? refusal.title
              : ''
            : t(key, {
                who: 'guestId' in refusal ? who(refusal.guestId) : '',
                by: 'by' in refusal ? refusal.by : '',
                item: 'item' in refusal ? refusal.item : '',
                name: 'name' in refusal ? refusal.name : '',
                count: UNDO_MINUTES,
              });

        return (
          <Text key={String(i)} size={15} weight="medium" style={styles.notSentIndent}>
            {line}
          </Text>
        );
      })}
      <View style={styles.notSentIndent}>
        <SecondaryButton
          label={t('service.floor.dismiss')}
          onPress={onDismiss}
          testID="floor.notSent.dismiss"
        />
      </View>
    </View>
  );
}

export function ShapeMark({ shape }: { shape: Shape }) {
  if (shape === 'clock')
    return (
      <View {...hidden}>
        <Glyph name="clock" size={14} ink={tokens.colorInkSecondary} />
      </View>
    );

  return (
    <View style={[styles.shape, styles[shape]]} {...hidden}>
      {shape === 'hatched' && <Hatch />}
    </View>
  );
}

function Hatch() {
  const id = `hatch${useId().replace(/:/g, '')}`;

  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <HatchPattern id={id} ground={tokens.colorTrack} />
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

export function HatchPattern({ id, ground }: { id: string; ground: string }) {
  return (
    <Pattern
      id={id}
      width={4}
      height={4}
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <Rect width={4} height={4} fill={ground} />
      <Path d="M0 0v4" stroke={tokens.colorInkTertiary} strokeWidth={2} />
    </Pattern>
  );
}

export function WordLine({ shape, said, size }: { shape: Shape; said: string; size: number }) {
  return (
    <View style={styles.wrap}>
      <ShapeMark shape={shape} />
      <Text size={size} weight="semibold" style={styles.grow}>
        {said}
      </Text>
    </View>
  );
}

export function FlagWords({ guest }: { guest: ServiceGuestRead }) {
  const { t } = useTranslation();
  const words = flagWords(t, guest.flags, 'meal');

  return (
    <>
      {words.map((word) => (
        <View key={word} style={styles.flag}>
          <Glyph name="flag" size={13} ink={tokens.colorBrokenText} />
          <Text size={14} weight="semibold" style={styles.flagText}>
            {word}
          </Text>
        </View>
      ))}
    </>
  );
}

function Group({
  group,
  movedUp,
  current,
  phone,
  onOpen,
}: {
  group: FloorGroup;
  movedUp: QueueMoved | null;
  current: string | null;
  phone: boolean;
  onOpen: (key: string) => void;
}) {
  const { t } = useTranslation();

  if (group.kind === 'noSection') {
    return (
      <View style={styles.none} testID="floor.none">
        <Glyph name="person" size={18} ink={tokens.colorInkSecondary} />
        <Text size={15} weight="medium" style={styles.grow}>
          {noSectionLine(t, group.lead)}
        </Text>
      </View>
    );
  }

  const other = group.kind === 'other';

  return (
    <View style={styles.group} testID={`floor.group.${group.kind}`}>
      <Text size={17} weight="bold" accessibilityRole="header">
        {other
          ? t('service.floor.other')
          : t('service.floor.yours', { section: group.section.name })}
      </Text>
      {group.tables.map((table) => (
        <Row
          key={table.key}
          table={table}
          movedBy={movedUp?.table.key === table.key ? movedUp.by : null}
          other={other}
          current={current === table.key}
          phone={phone}
          onPress={() => onOpen(table.key)}
        />
      ))}
    </View>
  );
}

function Row({
  table,
  movedBy,
  other,
  current,
  phone,
  onPress,
}: {
  table: FloorTable;
  movedBy: string | null;
  other: boolean;
  current: boolean;
  phone: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const served = t('service.floor.servedCount', { n: table.served, count: table.ordered });
  const covers = t('service.floor.covers', { count: table.covers });
  const name = tableName(t, table);
  const moved = movedBy == null ? null : t('service.queue.movedBy', { name: movedBy });
  const said = [
    name,
    ...(moved == null ? [] : [moved]),
    wordSaid(t, table),
    served,
    covers,
    ...(table.flagged.length > 0
      ? [t('service.floor.flaggedSaid', { count: table.flagged.length })]
      : []),
    ...(other && table.section != null ? [table.section.name] : []),
  ].join(', ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ selected: current }}
      style={({ pressed }) => [
        styles.rowCard,
        phone && styles.rowPhone,
        current && styles.rowCurrent,
        pressed && styles.pressed,
      ]}
      testID={`floor.row.${name}`}
    >
      <View style={[styles.grow, styles.rowText]}>
        <View style={styles.wrap}>
          <Text size={17} weight="bold">
            {name}
          </Text>
          {other && table.section != null && (
            <Text size={14} weight="medium" style={styles.secondary}>
              {table.section.name}
            </Text>
          )}
        </View>
        {moved != null && (
          <View style={styles.movedUp} testID={`floor.movedUp.${name}`}>
            <QueueGlyph paths={MOVED_UP_PATHS} ink={tokens.colorAccentText} side={15} />
            <Text size={14} weight="semibold" style={styles.accent}>
              {moved}
            </Text>
          </View>
        )}
        <WordLine shape={SHAPE_OF_WORD[table.word]} said={wordSaid(t, table)} size={15} />
        <View style={styles.meta}>
          <Text size={14} weight="medium" style={styles.secondary}>
            {served}
          </Text>
          <Text size={14} weight="medium" style={styles.secondary}>
            {covers}
          </Text>
          {table.flagged.length > 0 && (
            <View style={styles.flag}>
              <Glyph name="flag" size={13} ink={tokens.colorBrokenText} />
              <Text size={14} weight="semibold" style={styles.flagText}>
                {t('service.floor.flagged', { count: table.flagged.length })}
              </Text>
            </View>
          )}
        </View>
      </View>
      <Glyph name="chevron" size={20} ink={tokens.colorInkTertiary} />
    </Pressable>
  );
}

export function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.part}>
      <Text size={15} weight="bold" style={styles.secondary} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function stageSaid(t: TFunction, guest: ServiceGuestRead): { shape: Shape; said: string } {
  if (guest.order?.held === true) return { shape: 'hatched', said: t('service.held') };
  if (guest.order != null)
    return {
      shape: SHAPE_OF_STAGE[guest.order.stage],
      said: t(`service.stage.${guest.order.stage}`),
    };

  // No order and no reason: they have arrived and nothing is fired for the table.
  if (guest.noOrder == null) return { shape: 'grey', said: t('service.floor.word.notFiredYet') };

  return { shape: 'dashed', said: t(`service.noOrder.${guest.noOrder}`) };
}

/** Keeps its room, the tallest line it has shown, with no step offered, so its coming and going moves nothing below the strip (sc-102799, sc-1361). */
export function UndoLine({
  undo,
  kept,
  phone,
  onUndo,
}: {
  undo: Pick<Undoable, 'line' | 'until'> | null;
  kept: boolean;
  phone: boolean;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  const [room, setRoom] = useState(0);
  const roomHeld = { minHeight: room };
  if (undo == null) {
    return (
      <View
        style={[styles.undo, styles.undoHeld, roomHeld]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        testID="floor.undo.slot"
      >
        <View style={styles.grow}>
          <Text size={15} weight="semibold" accessible={false}>
            {' '}
          </Text>
          <Text size={13} weight="medium" accessible={false}>
            {' '}
          </Text>
        </View>
        <View style={[styles.undoButton, phone && styles.phoneHit]}>
          <Glyph name="undo" size={16} ink={tokens.colorAccentText} />
          <Text size={15} weight="semibold" accessible={false}>
            {t('service.floor.undo')}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.undo, styles.undoShown, roomHeld]}
      onLayout={({ nativeEvent }) => {
        const tall = Math.ceil(nativeEvent.layout.height);
        if (tall > room) setRoom(tall);
      }}
      testID="floor.undo"
    >
      <View style={styles.grow}>
        <Text size={15} weight="semibold">
          {undo.line}
        </Text>
        <Text size={13} weight="medium" style={styles.secondary}>
          {t('service.floor.undoUntil', { time: clock(undo.until) })}
        </Text>
        {kept && (
          <Text size={13} weight="semibold">
            {t('service.waitingToSend')}
          </Text>
        )}
      </View>
      <Pressable
        onPress={onUndo}
        accessibilityRole="button"
        accessibilityLabel={t('service.floor.undoLine', { line: undo.line })}
        style={[styles.undoButton, phone && styles.phoneHit]}
        testID="floor.undo.press"
      >
        <Glyph name="undo" size={16} ink={tokens.colorAccentText} />
        <Text size={15} weight="semibold" style={styles.accent} accessible={false}>
          {t('service.floor.undo')}
        </Text>
      </Pressable>
    </View>
  );
}

function TableView({
  read,
  table,
  wide,
  phone,
  freshness,
  keptOn,
  headingRef,
  onClose,
  onChoose,
  onSendBack,
  notSent,
  requestLines,
  addRef,
  onAddRequest,
  onTakeRequest,
  onDoneRequest,
  onDeclineRequest,
  onRequestRefused,
  undoLine,
  answerRefused,
  onAnswer,
}: {
  answerRefused: string | null;
  onAnswer: (press: AnswerPress) => void;
  requestLines: Readonly<Record<string, RequestLine>>;
  addRef: React.RefObject<ViewInstance | null>;
  onAddRequest: () => void;
  onTakeRequest: (request: GuestRequestRead) => void;
  onDoneRequest: (request: GuestRequestRead) => void;
  onDeclineRequest: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  onRequestRefused: (request: GuestRequestRead, line: RequestLine) => void;
  notSent: React.ReactNode;
  undoLine: React.ReactNode;
  read: FloorRead;
  table: FloorTable;
  wide: boolean;
  phone: boolean;
  freshness: Freshness;
  keptOn: Set<string | undefined>;
  headingRef: React.RefObject<ViewInstance | null>;
  onClose: () => void;
  onChoose: (order: ServiceOrderRead, guest: string, choice: HeldChoice) => void;
  onSendBack: SendBackPress;
}) {
  const { t } = useTranslation();
  const course = read.courses.find((one) => one.course.id === table.courseId);
  const courseOf = (id: string) =>
    read.courses.find((one) => one.course.id === id)?.course.name ?? '';
  const { flagged, trays } = table;

  return (
    <>
      <View style={styles.header}>
        {!wide && (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={[styles.floorBack, phone && styles.phoneHit]}
            testID="floor.table.back"
          >
            <Glyph name="back" size={22} ink={tokens.colorAccentText} />
            <Text size={16} weight="semibold" style={styles.accent}>
              {t('service.floor.back')}
            </Text>
          </Pressable>
        )}
        <View ref={headingRef}>
          <Text size={wide ? 28 : 30} weight="bold" accessibilityRole="header">
            {tableName(t, table)}
          </Text>
        </View>
        <WordLine shape={SHAPE_OF_WORD[table.word]} said={wordSaid(t, table)} size={16} />
        <Text size={15} weight="medium" style={styles.secondary}>
          {headerWords(t, table)}
        </Text>
        <Strip freshness={freshness} />
      </View>
      {notSent}
      {undoLine}
      {flagged.length > 0 && (
        <Part title={t('service.floor.flaggedGuests')}>
          {flagged.map((guest) => (
            <Flagged key={guest.id} guest={guest} />
          ))}
        </Part>
      )}
      <RequestsPart
        read={read}
        table={table}
        freshness={freshness}
        phone={phone}
        lines={requestLines}
        addRef={addRef}
        onAdd={onAddRequest}
        onTake={onTakeRequest}
        onDone={onDoneRequest}
        onDecline={onDeclineRequest}
        onRefused={onRequestRefused}
      />
      {trays.length > 0 && (
        <Part title={t('service.floor.trays')}>
          {trays.map((tray) => (
            <View key={tray.id} style={styles.tray}>
              <Text size={15} weight="semibold">
                {t('service.floor.tray', {
                  waiter: tray.waiter,
                  plates: t('service.floor.plates', { count: tray.plates }),
                  stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
                })}
              </Text>
              {tray.paused && (
                <StatusChip
                  look={{ tone: 'paused', shape: 'bars' }}
                  word={t('service.floor.paused')}
                  testID={`floor.paused.${tray.id}`}
                />
              )}
            </View>
          ))}
        </Part>
      )}
      <Part title={t('service.floor.seats')}>
        <Refused line={answerRefused} />
        <View style={styles.seats}>
          {table.guests.map((guest) => (
            <Seat
              key={guest.id}
              guest={guest}
              table={table}
              phone={phone}
              keptOn={keptOn}
              course={course}
              onAnswer={onAnswer}
              courseOf={courseOf}
              ready={(key) => course?.items.find((item) => item.key === key)}
              onChoose={onChoose}
              onSendBack={onSendBack}
            />
          ))}
        </View>
      </Part>
      <View style={styles.onIt}>
        <Text size={15} weight="semibold">
          {onItWords(t, table, dateLocale())}
        </Text>
      </View>
    </>
  );
}

/** A flagged guest's name, seat, dish and stage keep every word whole as a seat's do, measured against the box's own line (sc-136118). */
function Flagged({ guest }: { guest: FloorGuest }) {
  const [room, setRoom] = useState(0);

  return (
    <View style={styles.flagged} testID={`floor.flagged.${String(guest.seat)}`}>
      <View
        style={styles.flaggedText}
        onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      >
        <GuestWords guest={guest} room={room} dishSize={14} waits={false} />
      </View>
    </View>
  );
}

/** A guest's name, seat, flags, dish and stage: one rule for a seat's row and a flagged guest's, each at its own dish size (sc-135108, sc-136118). */
function GuestWords({
  guest,
  room,
  dishSize,
  waits,
  heads = false,
}: {
  guest: FloorGuest;
  room: number;
  dishSize: number;
  waits: boolean;
  heads?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <>
      <View style={styles.wrap}>
        <GrownWords
          size={16}
          weight="bold"
          room={room}
          {...(heads && { accessibilityRole: 'header' as const })}
        >
          {seatName(t, guest)}
        </GrownWords>
        {guest.name != null && (
          <GrownWords size={14} weight="medium" style={styles.secondary} room={room}>
            {t('service.floor.seat', { seat: guest.seat })}
          </GrownWords>
        )}
      </View>
      {flagWords(t, guest.flags, 'meal').map((word, index) => (
        <GrownFlag
          key={word}
          room={room}
          testID={`floor.flag.${String(guest.seat)}.${String(index)}`}
        >
          {word}
        </GrownFlag>
      ))}
      {guest.order != null && (
        <GrownWords size={dishSize} weight="medium" room={room}>
          {itemsOf(guest.order, t)}
        </GrownWords>
      )}
      <SeatStage {...stageSaid(t, guest)} waits={waits} />
    </>
  );
}

/** One flag on a table's sheet: main's mark beside its first line, its words growing and stepping down alone as a seat's do, measured against the line less the mark and its gap, in whole pixels (sc-142320, sc-146172). */
function GrownFlag({ room, testID, children }: { room: number; testID: string; children: string }) {
  const [first, setFirst] = useState<number | undefined>(undefined);

  return (
    <View style={styles.sheetFlag} testID={testID}>
      <View style={[styles.flagMark, { height: first }]}>
        <Glyph name="flag" size={FLAG_MARK} ink={tokens.colorBrokenText} />
      </View>
      <View style={styles.grow}>
        <GrownWords
          size={14}
          weight="semibold"
          style={styles.flagText}
          room={flagRoom(room, Platform.OS, PixelRatio.get())}
          onTextLayout={(event) => setFirst(event.nativeEvent.lines[0]?.height)}
        >
          {children}
        </GrownWords>
      </View>
    </View>
  );
}

function Seat({
  guest,
  table,
  phone,
  keptOn,
  course,
  onAnswer,
  courseOf,
  ready,
  onChoose,
  onSendBack,
}: {
  guest: FloorGuest;
  table: FloorTable;
  phone: boolean;
  keptOn: Set<string | undefined>;
  course: ServiceCourseRead | undefined;
  onAnswer: (press: AnswerPress) => void;
  courseOf: (id: string) => string;
  ready: (key: string) => { readyIn: number | null; name: string | null } | undefined;
  onChoose: (order: ServiceOrderRead, guest: string, choice: HeldChoice) => void;
  onSendBack: SendBackPress;
}) {
  const { t } = useTranslation();
  const buttons = useRef(new Map<string, ViewInstance | null>());
  const order = guest.order;
  const name = seatName(t, guest);
  const held = order?.held === true ? order : null;
  const anyReady = order != null && order.items.some((item) => item.state === 'ready');
  const readyIn = held?.holding.map((key) => ready(key)?.readyIn).find((n) => n != null) ?? null;
  const asked = askedOn(course, guest);
  const runOut = (held?.waitingForChoice ?? []).filter(
    (key) => !asked.some((one) => one.key === key),
  );
  const sendable = (plate: ServicePlateRead) => table.mayWrite && plate.stage === 'served';
  const owedBack = owesSentBack(guest);
  const [room, setRoom] = useState(0);
  const [changing, setChanging] = useState<string | null>(null);

  return (
    <View style={styles.seat} testID={`floor.seat.${String(guest.seat)}`}>
      <View style={styles.badge} {...hidden}>
        <Text
          size={SEAT_NUMBER}
          weight="bold"
          maxFontSizeMultiplier={capInDisc(SEAT_DISC, SEAT_NUMBER)}
          accessible={false}
        >
          {String(guest.seat)}
        </Text>
      </View>
      <View
        style={[styles.grow, styles.seatText]}
        onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      >
        <GuestWords
          guest={guest}
          room={room}
          dishSize={15}
          waits={orderWaits(guest, keptOn)}
          heads={seatShowsChoices(
            table.mayWrite,
            asked.length,
            answeredOn(course, guest).some((one) => one.item.key === changing) ? changing : null,
          )}
        />
        <AskedAt
          guest={guest}
          course={course}
          asked={asked}
          mayWrite={table.mayWrite}
          side={phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit}
          changing={changing}
          setChanging={setChanging}
          onAnswer={onAnswer}
        />
        {held != null && (
          <View style={styles.held}>
            {runOut.length > 0 ? (
              <Text size={14} weight="semibold" style={styles.attention}>
                {heldRunOutLine(
                  t,
                  runOut.map((key) => heldItem(t, ready(key), key)),
                )}
              </Text>
            ) : asked.length > 0 ? null : (
              <Text size={14} weight="medium" style={styles.secondary}>
                {[
                  held.holding.map((key) => heldItem(t, ready(key), key)).join(', '),
                  ...(readyIn == null ? [] : [t('service.readyIn', { minutes: readyIn })]),
                ].join(' · ')}
              </Text>
            )}
            {!table.mayWrite && held.choice != null && (
              <Text size={14} weight="semibold">
                {t(`service.choice.${held.choice}`)}
              </Text>
            )}
            {table.mayWrite && (
              <View style={styles.choices}>
                {HELD_CHOICES.filter((choice) => choice !== 'whatsReadyNow' || anyReady).map(
                  (choice) => {
                    const on = held.choice === choice;

                    return (
                      <Pressable
                        key={choice}
                        onPress={() => onChoose(held, name, choice)}
                        accessibilityRole="togglebutton"
                        accessibilityState={{ checked: on }}
                        style={[styles.choice, phone && styles.phoneHit, on && styles.choiceOn]}
                        testID={`floor.choice.${String(guest.seat)}.${choice}`}
                      >
                        {on && <Glyph name="tick" size={16} ink={tokens.colorAccentText} />}
                        <Text size={15} weight={on ? 'bold' : 'semibold'}>
                          {t(`service.choice.${choice}`)}
                        </Text>
                      </Pressable>
                    );
                  },
                )}
              </View>
            )}
            {keptOn.has(held.id) && (
              <Text size={13} weight="semibold" style={styles.chip}>
                {t('service.waitingToSend')}
              </Text>
            )}
          </View>
        )}
        {order != null && !owedBack && sendable(order) && (
          <View style={styles.start}>
            <SecondaryButton
              label={t('service.floor.sendBack')}
              ref={(button) => {
                buttons.current.set(order.id, button);
              }}
              onPress={() => onSendBack(order, name, buttons.current.get(order.id) ?? null)}
              testID={`floor.sendBack.${String(guest.seat)}`}
            />
          </View>
        )}
        {guest.owed.map((plate) => (
          <View key={plate.id} style={styles.owed}>
            <GrownWords size={14} weight="medium" room={Math.max(0, room - OWED_INSET)}>
              {[
                ...(plate.courseId === table.courseId ? [] : [courseOf(plate.courseId)]),
                t(`service.owed.${plate.owedReason ?? 'toFollow'}`),
                ...(plate.owedReason === 'sentBack' && plate.sentBack.length > 0
                  ? [t(`service.sentBack.${plate.sentBack[plate.sentBack.length - 1]!.reason}`)]
                  : []),
                itemsOf(plate, t),
              ].join(' · ')}
            </GrownWords>
            <SeatStage
              shape={SHAPE_OF_STAGE[plate.stage]}
              said={t(`service.stage.${plate.stage}`)}
              waits={keptOn.has(plate.id)}
            />
            {sendable(plate) && (
              <View style={styles.start}>
                <SecondaryButton
                  label={t('service.floor.sendBack')}
                  ref={(button) => {
                    buttons.current.set(plate.id, button);
                  }}
                  onPress={() => onSendBack(plate, name, buttons.current.get(plate.id) ?? null)}
                  testID={`floor.sendBack.${String(guest.seat)}.${plate.id}`}
                />
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

type Asked = { key: string; name: string; ask: ServiceAskRead }[];

function askedOn(course: ServiceCourseRead | undefined, guest: ServiceGuestRead): Asked {
  if (course == null) return [];

  return (guest.order?.waitingForChoice ?? []).flatMap((key) => {
    const ask = askedAbout(course, guest, key);
    const name = course.items.find((one) => one.key === key)?.name ?? null;

    return ask == null ? [] : [{ key, name: name ?? key, ask }];
  });
}

function answeredOn(course: ServiceCourseRead | undefined, guest: ServiceGuestRead) {
  return (course?.items ?? []).flatMap((item) => {
    const own = item.state === 'runOut' ? ownAnswer(guest.order, item.key) : null;
    const ask = item.asks?.find((one) => one.guestId === guest.id && one.ended === 'answered');

    return own == null || ask == null ? [] : [{ item, own, ask }];
  });
}

/** An asked guest's choices at their seat, and an answer that stands with Change while it is theirs and the plate is at To serve (sc-59426). */
function AskedAt({
  guest,
  course,
  asked,
  mayWrite,
  side,
  changing,
  setChanging,
  onAnswer,
}: {
  guest: ServiceGuestRead;
  course: ServiceCourseRead | undefined;
  asked: Asked;
  mayWrite: boolean;
  side: number;
  changing: string | null;
  setChanging: (item: string | null) => void;
  onAnswer: (press: AnswerPress) => void;
}) {
  const { t } = useTranslation();
  if (course == null) return null;
  const order = guest.order;
  const who = guest.name ?? t('service.floor.seat', { seat: guest.seat });
  const answered = answeredOn(course, guest);
  const changeable = mayWrite && order != null && order.stage === 'toServe' && order.trayId == null;
  const press = (one: AnswerPress) => {
    setChanging(null);
    onAnswer(one);
  };

  return (
    <>
      {asked.length > 0 && <AskingLine items={asked.map((one) => itemName(t, one.name))} />}
      {mayWrite &&
        asked.map((one) => (
          <AskChoices
            key={one.key}
            course={course}
            guest={guest}
            item={one.key}
            ask={one.ask}
            side={side}
            onAnswer={press}
          />
        ))}
      {answered.map(({ item, own, ask }) => {
        const now =
          own.with == null
            ? t('service.runOut.without', { item: itemName(t, item.name) })
            : t('service.runOut.now', {
                item: itemName(t, course.items.find((one) => one.key === own.with)?.name ?? null),
              });

        return (
          <View key={item.key} style={styles.held}>
            <View style={styles.nowChip}>
              <Glyph name="tick" size={16} ink={tokens.colorAccentText} />
              <Text size={14} weight="bold" style={styles.accent}>
                {now}
              </Text>
            </View>
            {changing === item.key ? (
              <>
                <AskChoices
                  course={course}
                  guest={guest}
                  item={item.key}
                  ask={ask}
                  side={side}
                  onAnswer={press}
                />
                <SecondaryButton
                  label={t('service.ask.cancel')}
                  onPress={() => setChanging(null)}
                  accessibilityLabel={t('service.ask.cancelSaid', { name: who })}
                  testID={`floor.ask.cancel.${guest.id}.${item.key}`}
                />
              </>
            ) : (
              changeable && (
                <SecondaryButton
                  label={t('service.ask.change')}
                  onPress={() => setChanging(item.key)}
                  accessibilityLabel={t('service.ask.changeSaid', { name: who })}
                  testID={`floor.ask.change.${guest.id}.${item.key}`}
                />
              )
            )}
          </View>
        );
      })}
    </>
  );
}

/** A seat's stage: its shape, its word as a seat's text in the room beside the shape, and Waiting to send after them while it waits. */
function SeatStage({ shape, said, waits }: { shape: Shape; said: string; waits: boolean }) {
  const { t } = useTranslation();
  const [room, setRoom] = useState(0);

  return (
    <View style={styles.wrap}>
      <ShapeMark shape={shape} />
      <View
        style={waits ? styles.shrinks : styles.grow}
        onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      >
        <GrownWords size={14} weight="semibold" room={room}>
          {said}
        </GrownWords>
      </View>
      {waits && (
        <Text size={13} weight="semibold" style={styles.chip}>
          {t('service.waitingToSend')}
        </Text>
      )}
    </View>
  );
}

function SendBackSheet({
  sending,
  lead,
  phone,
  onPick,
  onCancel,
  onSend,
}: {
  sending: SendingBack;
  lead: string | null;
  phone: boolean;
  onPick: (reason: SentBackReason) => void;
  onCancel: () => void;
  onSend: (reason: SentBackReason) => void;
}) {
  const { t } = useTranslation();
  const reason = sending.reason;
  const send = (
    <PrimaryButton
      label={t('service.floor.sendBack')}
      off={reason == null}
      paired={!phone}
      onPress={() => reason != null && onSend(reason)}
      testID="floor.sendBack.send"
    />
  );
  const cancel = (
    <SecondaryButton
      label={t('service.floor.cancel')}
      stacked={phone}
      paired={!phone}
      onPress={onCancel}
      testID="floor.sendBack.cancel"
    />
  );

  return (
    <View style={styles.sheet} testID="floor.sendBack.sheet">
      <View style={styles.header}>
        <Text size={22} weight="bold" accessibilityRole="header">
          {t('service.floor.sendBackTitle', { items: itemsInSentence(sending.plate, t) })}
        </Text>
        <Text size={15} weight="medium" style={styles.secondary}>
          {t('service.floor.sendBackWho', { guest: sending.guest, table: sending.table })}
        </Text>
      </View>
      <View accessibilityRole="radiogroup" style={styles.reasons}>
        {SENT_BACK_REASONS.map((one) => {
          const on = reason === one;

          return (
            <Pressable
              key={one}
              onPress={() => onPick(one)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={styles.reason}
              testID={`floor.reason.${one}`}
            >
              <View style={[styles.radio, on && styles.radioOn]} {...hidden} />
              <View style={[styles.grow, styles.reasonText]}>
                <Text size={16} weight="semibold">
                  {t(`service.sentBack.${one}`)}
                </Text>
                {one === 'allergyConcern' && (
                  <Text size={14} weight="medium" style={styles.secondary}>
                    {lead == null
                      ? t('service.floor.alertsTheLead')
                      : t('service.floor.alertsLead', { lead })}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
      <SheetActions>
        {phone ? (
          <>
            {send}
            {cancel}
          </>
        ) : (
          <>
            {cancel}
            {send}
          </>
        )}
      </SheetActions>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorInset },
  centred: { alignItems: 'center', justifyContent: 'center', gap: tokens.spaceLg },
  row: { flex: 1, flexDirection: 'row' },
  grow: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  accent: { color: tokens.colorAccentText },
  movedUp: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  docked: {
    width: 520,
    borderLeftWidth: 1,
    borderLeftColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  dockedBody: { padding: tokens.spaceXl },
  sheetScroll: { flexShrink: 1 },
  sheetBody: {
    paddingHorizontal: tokens.spaceXl,
    paddingTop: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
  },
  listPane: { width: 400, flexGrow: 0, borderRightWidth: 1, borderRightColor: tokens.colorBorder },
  body: { paddingTop: tokens.spaceSm, gap: tokens.spaceXl, paddingBottom: 40 },
  back: { minHeight: tokens.sizeHit, justifyContent: 'center', alignSelf: 'flex-start' },
  backTo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  header: { gap: tokens.spaceXs },
  strip: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  live: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  start: { alignItems: 'flex-start' },
  notSent: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
  },
  notSentHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  notSentIndent: { paddingLeft: 28, alignItems: 'flex-start' },
  moved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
    borderWidth: 1,
    borderColor: tokens.colorAccentTintBorder,
  },
  none: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorControlBorder,
  },
  group: { gap: tokens.spaceSm },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    minHeight: 76,
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  rowPhone: { minHeight: 84, paddingHorizontal: tokens.spaceLg },
  rowCurrent: {
    backgroundColor: tokens.colorAccentTint,
    borderColor: tokens.colorAccent,
    borderLeftWidth: 4,
  },
  pressed: { opacity: tokens.opacityPressed },
  rowText: { gap: 5 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2 },
  shape: { width: 14, height: 14 },
  ring: { borderRadius: 7, borderWidth: 2, borderColor: tokens.colorInk },
  dot: { borderRadius: 7, backgroundColor: tokens.colorAccentTintBorder },
  hatched: {
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: tokens.colorInkTertiary,
    overflow: 'hidden',
  },
  dashed: {
    borderRadius: 7,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkTertiary,
  },
  grey: { borderRadius: 3, backgroundColor: tokens.colorTrack },
  filled: { borderRadius: 3, backgroundColor: tokens.colorAccent },
  flag: { flexDirection: 'row', alignItems: 'center', gap: FLAG_GAP },
  sheetFlag: { flexDirection: 'row', alignItems: 'flex-start', gap: FLAG_GAP },
  flagMark: { justifyContent: 'center' },
  flagText: { color: tokens.colorBrokenText },
  part: { gap: tokens.spaceSm },
  flagged: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorBrokenTint,
  },
  flaggedText: { gap: 4 },
  tray: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    overflow: 'hidden',
  },
  seats: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  seat: {
    flexGrow: 1,
    flexBasis: 300,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    padding: 14,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  badge: {
    width: SEAT_DISC,
    height: SEAT_DISC,
    borderRadius: SEAT_DISC / 2,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seatText: { gap: tokens.spaceXs },
  shrinks: { flexShrink: 1, minWidth: 0 },
  held: { gap: tokens.spaceSm, alignItems: 'flex-start' },
  nowChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccentTint,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
  },
  choiceOn: { backgroundColor: tokens.colorAccentTint, borderColor: tokens.colorAccent },
  phoneHit: { minHeight: tokens.sizeHitPhonePrimary },
  owed: {
    gap: tokens.spaceXs,
    paddingLeft: tokens.spaceMd,
    borderLeftWidth: OWED_RULE,
    borderLeftColor: tokens.colorControlBorder,
  },
  onIt: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  floorBack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: tokens.sizeHit,
    alignSelf: 'flex-start',
  },
  undo: {
    minHeight: 72,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
  },
  undoShown: { backgroundColor: tokens.colorInset },
  undoHeld: { opacity: 0 },
  undoButton: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sheet: {
    gap: tokens.spaceXl,
    paddingTop: 27 - SHEET_GRABBER_STRIP,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
  },
  reasons: { gap: tokens.spaceSm },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    minHeight: 52,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  reasonText: { gap: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: tokens.colorControlBorder,
  },
  radioOn: { borderWidth: 7, borderColor: tokens.colorAccent },
});

/** A card's line after Done or a decline: none once it closed, none for a blank reason, which the field itself names, and none for a refusal, whose re-read takes the buttons away. */
function closedLines(
  rest: Record<string, RequestLine>,
  id: string,
  answer: RequestClosing,
): Record<string, RequestLine> {
  if (answer === 'closed' || answer === 'blank' || answer === 'refused') return rest;

  return { ...rest, [id]: answer === 'failed' ? 'closeFailed' : answer };
}
