import {
  type FloorRead,
  type GuestRequestRead,
  type NextAsk,
  type NextHeld,
  type NextOffer,
  type NextView,
  DECLINE_REASON_MAX,
  PLATES_PER_TRIP,
} from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/intoView.ts';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { askTitle } from '../../kit/askWords.ts';
import { heldRunOutLine } from '../../kit/runOutWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { DrawnField } from '../DrawnField.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { Chevron, Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { KeptCard, useShowsOverKeys } from './NextList.tsx';
import {
  Beside,
  Card,
  CardHead,
  Choice,
  FactTile,
  FactTiles,
  Flags,
  Hair,
  INK2,
  KITCHEN_BLUE,
  NameSeat,
  Press,
  SeatDisc,
  Strip,
  Tag,
  WaitsToSend,
  useLanding,
} from './NextKit.tsx';
import type { NextActs } from './nextActs.ts';
import { type Now, type Row, askKey, kitchenRows, stillWaiting } from './nextNow.ts';
import {
  dishOf,
  flagsOf,
  hourOf,
  nameOf,
  refusedWords,
  seatOf,
  spoken,
  storyWords,
  waitingWords,
  whoOf,
} from './nextWords.ts';
import { usePress } from './PressZone.tsx';

const choiceWaits = (now: Now, plate: string) =>
  now.steps.some(
    (step) =>
      now.kept.includes(step.id) &&
      'tap' in step &&
      step.tap.kind === 'choice' &&
      step.tap.plate === plate,
  );

function ToFollow() {
  const { t } = useSpeech();
  const mark = useMarkSize(14);

  return (
    <View style={styles.mark}>
      <Beside words={14} mark={mark}>
        <Mark name="undo" size={mark} ink={tokens.colorInk} weight={2.4} />
      </Beside>
      <Words size={14} weight="semibold">
        {t('service.owed.toFollow')}
      </Words>
    </View>
  );
}

function HeldChoices({ now, held, acts }: { now: Now; held: NextHeld; acts: NextActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const guest = nameOf(speech, held.guest);
  const chosen = held.order.choice;
  const offers = held.anyReady
    ? (['whatsReadyNow', 'waitForAll'] as const)
    : (['waitForAll'] as const);

  return (
    <View style={styles.choices} accessibilityRole="radiogroup">
      {offers.map((choice) => (
        <Choice
          key={choice}
          label={t(`service.choice.${choice}`)}
          says={t('service.next.choiceFor', { choice: t(`service.choice.${choice}`), guest })}
          chosen={chosen === choice}
          onPress={() => acts.choose(held.order.id, choice)}
          testID={`next.choice.${held.order.id}.${choice}`}
        />
      ))}
      {choiceWaits(now, held.order.id) && <WaitsToSend />}
    </View>
  );
}

/** In the place of a tray just served: who at that table still has a dish to come. */
export function StillWaitingCard({ now, acts }: { now: Now; acts: NextActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const landing = useLanding('still');
  const rows = stillWaiting(now);
  const [first] = rows;
  if (first == null) return null;

  return (
    <Card testID="next.still">
      <CardHead
        ref={landing}
        glyph="flame"
        colour={KITCHEN_BLUE}
        title={t('service.next.stillWaiting', { table: first.table.name ?? '' })}
      />
      {rows.map((row, index) => {
        const { dish, ready } = waitingWords(speech, row, now.at);

        return (
          <View key={row.key}>
            {index > 0 && <Hair />}
            <View style={styles.waiting}>
              <View
                style={styles.lines}
                accessible
                accessibilityLabel={spoken([
                  whoOf(speech, row.guest),
                  ...flagsOf(speech, row.guest),
                  row.held == null && t('service.owed.toFollow'),
                  dish,
                  ready,
                ])}
              >
                <Wording size={16} line={1.35} weight="semibold">
                  {nameOf(speech, row.guest)}
                </Wording>
                {row.guest.name != null && (
                  <Words size={14} line={1.35} ink={INK2}>
                    {seatOf(speech, row.guest)}
                  </Words>
                )}
                <Flags guest={row.guest} />
                {row.held == null && <ToFollow />}
                <Words size={15} line={1.35}>
                  {dish}
                </Words>
                {ready != null && (
                  <Words size={14} line={1.35} ink={INK2} figures>
                    {ready}
                  </Words>
                )}
              </View>
              {row.held != null && <HeldChoices now={now} held={row.held} acts={acts} />}
            </View>
          </View>
        );
      })}
      <View style={styles.mainRow}>
        <Press
          label={t('service.next.nextTray')}
          kind="primary"
          wide
          lands="goOn"
          onPress={acts.goOn}
          testID="next.goOn"
        />
      </View>
    </Card>
  );
}

function Ends({
  start,
  end,
  marked = false,
}: {
  start: ReactNode;
  end: ReactNode;
  marked?: boolean;
}) {
  return (
    <View style={[styles.ends, marked && styles.endsMarked]}>
      <View style={styles.endsStart}>{start}</View>
      {end}
    </View>
  );
}

export function KitchenCard({ now, floor, view }: { now: Now; floor: FloorRead; view: NextView }) {
  const speech = useSpeech();
  const { t } = speech;
  const rows = kitchenRows(floor, view);
  if (rows.length === 0) return null;

  return (
    <Card testID="next.kitchen">
      <CardHead glyph="flame" colour={KITCHEN_BLUE} title={t('service.held')} />
      {rows.map((row, index) => (
        <View key={row.key}>
          {index > 0 && <Hair />}
          <KitchenRow row={row} at={now.at} waits={choiceWaits(now, row.key)} />
        </View>
      ))}
    </Card>
  );
}

function KitchenRow({ row, at, waits }: { row: Row; at: string; waits: boolean }) {
  const speech = useSpeech();
  const { t } = speech;
  const { dish, ready } = waitingWords(speech, row, at);
  const where = t('service.next.kitchenSeat', {
    table: row.table.name ?? '',
    seat: seatOf(speech, row.guest),
  });
  const how =
    row.held == null
      ? t('service.owed.toFollow')
      : row.held.order.choice == null
        ? null
        : t(`service.choice.${row.held.order.choice}`);

  return (
    <View
      style={[styles.waiting, styles.lines]}
      accessible
      accessibilityLabel={spoken([
        row.guest.name,
        where,
        ...flagsOf(speech, row.guest),
        dish,
        ready,
        how,
        waits && t('service.waitingToSend'),
      ])}
      testID={`next.kitchen.${row.key}`}
    >
      <Ends
        start={
          <Wording size={16} line={1.35} weight="semibold">
            {nameOf(speech, row.guest)}
          </Wording>
        }
        end={
          <Words size={14} line={1.35} ink={INK2} figures>
            {where}
          </Words>
        }
      />
      <Flags guest={row.guest} />
      <Words size={15} line={1.35}>
        {dish}
      </Words>
      {(ready != null || how != null) && (
        <Ends
          marked={row.held == null}
          start={
            ready != null && (
              <Words size={14} line={1.35} ink={INK2} figures>
                {ready}
              </Words>
            )
          }
          end={
            row.held == null ? (
              <ToFollow />
            ) : (
              how != null && (
                <Words size={14} line={1.35} ink={INK2}>
                  {how}
                </Words>
              )
            )
          }
        />
      )}
      {waits && <WaitsToSend />}
    </View>
  );
}

/** Guests whose dish has run out and whom nobody has asked: they wait for the floor lead. */
export function HeldCard({ view }: { view: NextView }) {
  const speech = useSpeech();
  const { t } = speech;
  const rows = view.waiting.filter((held) => held.runOut.length > 0 && !held.asked.includes(true));
  if (rows.length === 0) return null;

  return (
    <Card testID="next.held">
      <CardHead
        glyph="pause"
        colour={KITCHEN_BLUE}
        title={t('service.runOut.heldTitle', { count: rows.length })}
      />
      <Words size={14} line={1.35} ink={INK2} accessible>
        {t('service.runOut.heldNote')}
      </Words>
      {rows.map((held, index) => {
        const line = heldRunOutLine(speech.i18n.t, held.runOut);
        const where = t('service.next.kitchenSeat', {
          table: held.table.name ?? '',
          seat: seatOf(speech, held.guest),
        });

        return (
          <View key={held.order.id}>
            {index > 0 && <Hair />}
            <View
              style={[styles.waiting, styles.lines]}
              accessible
              accessibilityLabel={spoken([
                held.guest.name,
                where,
                ...flagsOf(speech, held.guest),
                line,
              ])}
            >
              <Ends
                start={
                  <Wording size={16} line={1.35} weight="semibold">
                    {nameOf(speech, held.guest)}
                  </Wording>
                }
                end={
                  <Words size={14} line={1.35} ink={INK2} figures>
                    {where}
                  </Words>
                }
              />
              <Flags guest={held.guest} />
              <Words size={15} line={1.35}>
                {line}
              </Words>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function RoundPress({
  glyph,
  says,
  off,
  onPress,
  testID,
}: {
  glyph: 'minus' | 'plus';
  says: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();

  return (
    <Pressable
      onPress={() => press(onPress)}
      disabled={off}
      style={({ pressed }) => [styles.step, (pressed || off) && styles.dim]}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <Mark name={glyph} size={18} ink={tokens.colorInk} weight={2.4} />
    </Pressable>
  );
}

export function OfferCard({
  now,
  offer,
  trip,
  acts,
}: {
  now: Now;
  offer: NextOffer;
  trip: number;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const owed = offer.plates.filter((one) => one.owed);
  const since = owed
    .map((one) => one.plate.owedAt)
    .filter((at): at is string => at != null)
    .sort()[0];

  return (
    <Card testID="next.offer">
      <CardHead
        glyph="inbox"
        title={t('service.next.nextTray')}
        end={owed.length > 0 && <Tag word={t('service.queue.owedTag')} glyph="clock" />}
      />
      <View style={styles.lines} accessible>
        <Wording size={24} line={1.2} weight="bold">
          {offer.table.name ?? ''}
        </Wording>
        <Words size={15} line={1.35} ink={INK2} figures>
          {since == null
            ? t('service.next.plates', { count: offer.plates.length })
            : t('service.queue.owedSince', { count: owed.length, time: hourOf(since) })}
        </Words>
      </View>
      <View style={styles.plates}>
        {offer.plates.map((plate, index) => {
          const dish = dishOf(speech, plate, new Set(plate.plate.toFollow ?? []));
          const reason = plate.plate.owedReason;
          const first =
            plate.owed && reason != null
              ? t('service.next.first', { why: t(`service.owed.${reason}`) })
              : null;

          return (
            <View key={plate.plate.id}>
              {index > 0 && <Hair inset={48} />}
              <View
                style={styles.plate}
                accessible
                accessibilityLabel={spoken([
                  whoOf(speech, plate.guest),
                  ...flagsOf(speech, plate.guest),
                  first,
                  dish,
                ])}
              >
                <SeatDisc seat={plate.guest.seat} />
                <View style={[styles.grow, styles.lines]}>
                  <NameSeat guest={plate.guest} />
                  <Flags guest={plate.guest} />
                  {first != null && (
                    <View style={styles.mark}>
                      <Beside words={14} mark={14}>
                        <Mark name="undo" size={14} ink={tokens.colorInk} weight={2.4} />
                      </Beside>
                      <Words size={14} weight="semibold" style={styles.shrink}>
                        {first}
                      </Words>
                    </View>
                  )}
                  <View style={styles.tile}>
                    <FactTile glyph="menu" label={t('menuPicks.dish')} across>
                      <Words size={15} weight="semibold">
                        {dish}
                      </Words>
                    </FactTile>
                  </View>
                </View>
              </View>
            </View>
          );
        })}
      </View>
      <Hair />
      <View style={styles.trip}>
        <Words size={15} weight="semibold" accessible style={styles.grow}>
          {t('service.next.perTrip')}
        </Words>
        <RoundPress
          glyph="minus"
          says={t('service.next.perTripFewer')}
          off={trip <= PLATES_PER_TRIP.least}
          onPress={() => acts.perTrip(-1)}
          testID="next.perTrip.fewer"
        />
        <Words
          size={20}
          line={1}
          weight="bold"
          figures
          accessible
          accessibilityLabel={t('service.next.perTripNow', { count: trip })}
          style={styles.count}
        >
          {String(trip)}
        </Words>
        <RoundPress
          glyph="plus"
          says={t('service.next.perTripMore')}
          off={trip >= PLATES_PER_TRIP.most}
          onPress={() => acts.perTrip(1)}
          testID="next.perTrip.more"
        />
      </View>
      {now.refused?.kind === 'start' && (
        <View style={styles.refused}>
          <Strip
            look="ruby"
            glyph="wifiOff"
            words={refusedWords(speech, now.before, now.refused)}
            testID="next.startRefused"
          />
        </View>
      )}
      <View style={styles.mainRow}>
        <Press
          label={t('service.next.start')}
          kind="primary"
          wide
          lands="start"
          onPress={acts.start}
          testID="next.start"
        />
      </View>
    </Card>
  );
}

export function GivenCard({ view }: { view: NextView }) {
  const speech = useSpeech();
  const { t } = speech;
  const { given } = view;
  if (given == null) return null;
  const line = `${given.table.name ?? ''} · ${t('service.next.plates', { count: given.plates.length })}`;

  return (
    <Card testID="next.given">
      <CardHead glyph="inbox" title={t('service.next.givenYou')} />
      <Words size={18} weight="bold" figures accessible style={styles.givenLine}>
        {line}
      </Words>
    </Card>
  );
}

export function AskCard({
  ask,
  open,
  onOpen,
  children,
}: {
  ask: NextAsk;
  open: boolean;
  onOpen: () => void;
  /** The question itself, on an iPad held upright, where it opens under its own line. */
  children?: ReactNode;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const landing = useLanding(`ask.${askKey(ask)}`);
  const title = askTitle(speech.i18n.t, ask, ask.table.name ?? '');

  return (
    <View style={[styles.ask, open && styles.askOpen]}>
      <Pressable
        ref={landing}
        onPress={() => press(onOpen)}
        style={({ pressed }) => [styles.askLine, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={spoken([t('service.ask.kicker'), title])}
        accessibilityState={{ selected: open }}
        testID="next.ask"
      >
        <View style={[styles.grow, styles.askWords]}>
          <View style={styles.askTags}>
            <Tag word={t('service.ask.kicker')} glyph="request" look="topaz" />
            {open && <Tag word={t('service.ask.open')} glyph="arrow" look="card" />}
          </View>
          <Wording size={18} weight="bold">
            {title}
          </Wording>
        </View>
        <Chevron />
      </Pressable>
      {children}
    </View>
  );
}

/** One guest's request: its first lines stay with its buttons however far the list has gone. */
export function RequestCard({
  now,
  floor,
  request,
  acts,
}: {
  now: Now;
  floor: FloorRead;
  request: GuestRequestRead;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const story = storyWords(speech);
  const stacked = useStacked();
  const mark = useMarkSize(14);
  const lines = useLanding(`lines.${request.id}`);
  const table =
    floor.courses[0]?.tables.find((one) => one.key === request.table)?.name ?? request.table ?? '';
  const where =
    request.seat == null ? table : t('service.next.requestSeat', { table, seat: request.seat });
  const whereSaid = request.seat == null ? table : story.seatSaid(table, request.seat);
  const yours = request.takenBy?.you === true;
  const beaten = now.beaten.includes(request.id) && request.takenBy != null;
  const declining = now.declining?.request === request.id ? now.declining : null;
  const refused =
    now.refused?.kind === 'request' && now.refused.request === request.id ? now.refused : null;
  const says = (action: string) => spoken([action, request.words, whereSaid]);
  const act = yours ? t('service.floor.requests.done') : t('service.floor.requests.take');
  const no = t('service.floor.requests.decline');

  return (
    <KeptCard
      testID={`next.request.${request.id}`}
      head={
        <View
          ref={lines}
          style={styles.asked}
          accessible
          accessibilityLabel={spoken([
            t('service.next.request', { where: whereSaid }),
            request.words,
          ])}
        >
          <View style={styles.mark}>
            <Beside words={13} mark={mark}>
              <Mark name="request" size={mark} ink={INK2} weight={2.4} />
            </Beside>
            <Words size={13} weight="semibold" ink={INK2} figures style={styles.shrink}>
              {t('service.next.request', { where })}
            </Words>
          </View>
          <Wording size={17} weight="semibold">
            {request.words}
          </Wording>
        </View>
      }
      decisions={
        beaten || declining != null ? null : (
          <View style={[styles.decisions, stacked && styles.stacked]}>
            <View style={!stacked && styles.half}>
              <Press
                label={act}
                says={says(act)}
                kind="primary"
                tight
                wide
                lands={`request.${request.id}`}
                onPress={() =>
                  yours ? acts.doneRequest(request.id) : acts.takeRequest(request.id)
                }
                testID={`next.request.${request.id}.${yours ? 'done' : 'take'}`}
              />
            </View>
            <View style={!stacked && styles.half}>
              <Press
                label={no}
                says={says(no)}
                tight
                tall
                wide
                lands={`decline.${request.id}`}
                onPress={() => acts.startDecline(request.id)}
                testID={`next.request.${request.id}.decline`}
              />
            </View>
          </View>
        )
      }
    >
      <FactTiles>
        <FactTile glyph="person" label={story.onIt}>
          <Words size={15} weight="semibold">
            {request.takenBy == null ? story.nobody : yours ? story.you : request.takenBy.name}
          </Words>
        </FactTile>
        <FactTile glyph="clock" label={story.opened}>
          <Words size={15} weight="semibold" figures>
            {hourOf(request.openedAt)}
          </Words>
        </FactTile>
      </FactTiles>
      {beaten && request.takenBy != null && (
        <NoticeCard
          look="topaz"
          title={t('service.floor.requests.notTaken', {
            name: request.takenBy.name,
            time: hourOf(request.takenAt ?? request.openedAt),
          })}
          testID={`next.request.${request.id}.notTaken`}
        />
      )}
      {refused != null && (
        <Strip
          look="ruby"
          glyph="wifiOff"
          words={refusedWords(speech, floor, refused)}
          testID={`next.request.${request.id}.refused`}
        />
      )}
      {declining != null && <DeclineForm declining={declining} acts={acts} />}
    </KeptCard>
  );
}

function DeclineForm({
  declining,
  acts,
}: {
  declining: NonNullable<Now['declining']>;
  acts: NextActs;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const [came] = useState(declining.reason);
  const label = t('service.floor.requests.reason');
  const form = useRef<ViewInstance>(null);
  const shows = useShowsOverKeys();
  const keys = useKeysUp();
  const { reason } = declining;
  // As the keys come up, and as it is typed in: iOS brings back a field scrolled away only to the list's edge, under the lines that stay there.
  useEffect(() => {
    if (!keys) return;
    const up = setTimeout(() => shows(form.current), SETTLED_MS);

    return () => clearTimeout(up);
  }, [keys, shows, reason]);

  return (
    <View ref={form} collapsable={false} style={styles.form}>
      <View style={styles.field}>
        <Words size={15} weight="semibold">
          {label}
        </Words>
        <DrawnField
          value={declining.reason}
          onChangeText={acts.writeReason}
          accessibilityLabel={label}
          maxLength={DECLINE_REASON_MAX}
          autoFocus={came === ''}
          wrong={declining.wrong}
          returnKeyType="done"
          onSubmitEditing={acts.decline}
          testID="next.decline.reason"
        />
        <View style={styles.fieldFoot}>
          <Words
            size={13}
            line={1.4}
            weight="semibold"
            ink={tokens.colorBrokenText}
            accessible={declining.wrong}
            style={styles.grow}
          >
            {declining.wrong ? t('service.floor.requests.sayWhy') : ''}
          </Words>
          <Words size={13} line={1.4} ink={INK2} figures accessible>
            {t('service.floor.requests.wordsCount', {
              count: declining.reason.length,
              max: DECLINE_REASON_MAX,
            })}
          </Words>
        </View>
      </View>
      <View style={[styles.decisions, stacked && styles.stacked]}>
        <View style={!stacked && styles.half}>
          <Press
            label={t('service.floor.requests.keep')}
            wide
            tight
            tall
            onPress={acts.keepRequest}
            testID="next.decline.keep"
          />
        </View>
        <View style={!stacked && styles.more}>
          <Press
            label={t('service.floor.requests.declineSend')}
            kind="primary"
            wide
            tight
            onPress={acts.decline}
            testID="next.decline.send"
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  lines: { gap: 4 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  waiting: { paddingVertical: 12 },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
  },
  mainRow: { paddingTop: 4, paddingBottom: 10 },
  ends: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  endsMarked: { alignItems: 'center' },
  endsStart: { flexShrink: 1, minWidth: 0 },
  plates: { paddingTop: 4 },
  plate: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  tile: { paddingTop: 2 },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  step: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: tokens.colorNeutralFill,
  },
  count: { minWidth: 28, textAlign: 'center' },
  refused: { paddingBottom: 8 },
  givenLine: { paddingBottom: 8 },
  askLine: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  ask: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(20,22,28,0.04), 0 8px 24px rgba(20,22,28,0.05)',
  },
  askOpen: { backgroundColor: tokens.colorAccentTint },
  askWords: { gap: 8 },
  askTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  asked: { gap: 8 },
  decisions: { flexDirection: 'row', gap: 8, paddingTop: 2 },
  stacked: { flexDirection: 'column' },
  half: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  more: { flexGrow: 1.4, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  form: { gap: 8 },
  field: { gap: 6, paddingTop: 8, paddingBottom: 12 },
  fieldFoot: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dim: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
