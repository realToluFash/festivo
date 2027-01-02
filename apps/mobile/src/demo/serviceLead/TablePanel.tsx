import type { FloorGuest, FloorRead, FloorTable, ServicePlateRead } from '@soirely/domain';
import { openRequestsAt } from '@soirely/domain';
import { Fragment, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { headerWords, heldItem, onItWords } from '../../kit/floorRequestWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { PanelFrame } from '../kitchenStation/StationSheets.tsx';
import { useArrival } from '../layerHooks.ts';
import { Mark, type StageGlyph, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import {
  Card,
  CardHead,
  FactTile,
  FactTiles,
  Flags,
  Hair,
  INK2,
  NameSeat,
  SeatDisc,
  StageDisc,
  VIOLET,
  useLanding,
} from '../serviceNext/NextKit.tsx';
import { flagsOf, nameOf, seatOf, spoken, storyWords } from '../serviceNext/nextWords.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { LinkButton } from '../writeToGuests/WriteParts.tsx';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { COUNTS, RUBY } from './LeadKit.tsx';
import type { LeadActs } from './leadScreen.ts';
import { dishWord } from './leadWords.ts';
import { TableState } from './RoomCards.tsx';

/** How wide an opened table stands beside the page, and over it on an upright iPad. */
export const TABLE_BESIDE = 420;
const OVER = 480;
const OVER_TALL = 900;

interface TableProps {
  floor: FloorRead;
  table: FloorTable;
  acts: LeadActs;
}

/** An opened table on an iPad on its side: a column of the page, which makes room for it. */
export function TableBeside({ top, ...props }: TableProps & { top: number }) {
  const { t } = useSpeech();
  const [more, setMore] = useState(false);
  const height = useRef(0);
  const look = (y: number, room: number, content: number) => setMore(content - y - room > 24);

  return (
    <View style={[styles.beside, { paddingTop: top }]} testID="lead.opened">
      <View style={styles.bar}>
        <LinkButton
          label={t('service.room.close')}
          size={17}
          weight="regular"
          onPress={props.acts.close}
          testID="lead.opened.close"
        />
      </View>
      <View style={styles.room}>
        <ScrollView
          style={styles.room}
          contentContainerStyle={styles.body}
          onLayout={({ nativeEvent }) => {
            height.current = nativeEvent.layout.height;
          }}
          onContentSizeChange={(_wide, tall) => look(0, height.current, tall)}
          onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) =>
            look(contentOffset.y, layoutMeasurement.height, contentSize.height)
          }
          scrollEventThrottle={64}
          testID="lead.opened.body"
        >
          <Table {...props} />
        </ScrollView>
        <MoreFade on="page" shown={more} />
      </View>
    </View>
  );
}

/** An opened table over an upright iPad. */
export function TableOver(props: TableProps) {
  const { t } = useSpeech();

  return (
    <PanelFrame
      close={t('service.room.close')}
      lined
      form={{ dialog: OVER, most: OVER_TALL }}
      onClose={props.acts.close}
      testID="lead.opened"
    >
      <Table {...props} />
    </PanelFrame>
  );
}

function Table({ floor, table, acts }: TableProps) {
  const speech = useSpeech();
  const { t, i18n } = speech;
  const heading = useArrival(false);
  const open = openRequestsAt(floor, table.key).length;

  return (
    <View style={styles.all}>
      <View style={styles.head}>
        <View style={styles.names}>
          <Wording
            ref={heading}
            size={28}
            line={1.1}
            weight="bold"
            tracking={-0.02}
            accessible
            heading
          >
            {table.name ?? ''}
          </Wording>
          <View accessible>
            <TableState table={table} size={16} />
          </View>
          <Words size={15} line={1.3} ink={INK2} figures accessible>
            {headerWords(i18n.t, table)}
          </Words>
        </View>
        <SeatRing guests={table.guests} />
      </View>
      {open > 0 && <RequestsPress count={open} onPress={() => acts.requests(table.key)} />}
      {table.flagged.length > 0 && (
        <Card testID="lead.opened.flagged">
          <CardHead glyph="flag" colour={RUBY} title={t('service.floor.flaggedGuests')} />
          {table.flagged.map((guest, at) => (
            <Fragment key={guest.id}>
              {at > 0 && <Hair />}
              <Seat {...{ floor, table, guest }} flagged />
            </Fragment>
          ))}
        </Card>
      )}
      {table.trays.length > 0 && (
        <Card testID="lead.opened.trays">
          <CardHead glyph="inbox" title={t('service.floor.trays')} />
          {table.trays.map((tray) => (
            <TrayRow key={tray.id} {...tray} />
          ))}
        </Card>
      )}
      <Card testID="lead.opened.seats">
        <CardHead glyph="seat" title={t('service.floor.seats')} />
        {table.guests.map((guest, at) => (
          <Fragment key={guest.id}>
            {at > 0 && <Hair />}
            <Seat {...{ floor, table, guest }} />
          </Fragment>
        ))}
      </Card>
      <Words size={14} line={1.4} ink={INK2} accessible style={styles.onIt}>
        {onItWords(i18n.t, table, speech.locale)}
      </Words>
    </View>
  );
}

interface Stage {
  word: string;
  glyph: StageGlyph;
  colour: string | null;
  seat: { backgroundColor: string; ink: string };
}

const QUIET = { backgroundColor: tokens.colorNeutralFill, ink: INK2 };
const on = (colour: string) => ({ backgroundColor: colour, ink: tokens.colorInkOnDark });

/** Where a guest's plate is, as its own word and mark, and as its seat on the ring. */
function stageOf({ t }: Speech, { order, noOrder }: FloorGuest): Stage {
  const { kitchen, choice, toServe, served, onTray } = COUNTS;
  if (order == null)
    return noOrder == null
      ? {
          word: t('service.floor.word.notFiredYet'),
          glyph: 'hourglass',
          colour: null,
          seat: QUIET,
        }
      : { word: t(`service.noOrder.${noOrder}`), glyph: 'userX', colour: null, seat: QUIET };
  if ((order.waitingForChoice?.length ?? 0) > 0)
    return { word: t('service.room.waitingForChoice'), ...choice, seat: on(choice.colour) };
  if (order.held === true)
    return {
      word: t('service.held'),
      ...kitchen,
      seat: { backgroundColor: 'rgba(42,98,232,0.2)', ink: kitchen.colour },
    };
  const look = order.stage === 'served' ? served : order.stage === 'toServe' ? toServe : onTray;

  return {
    word: t(`service.stage.${order.stage}`),
    glyph: look.glyph,
    colour: look.colour,
    seat: on(look.colour),
  };
}

const dishesOf = (speech: Speech, order: ServicePlateRead) =>
  order.items.map(({ name }) => dishWord(speech, name)).join(', ');

/** What a plate waits for, how long, and what its guest asked for meanwhile. */
function heldLine(
  speech: Speech,
  floor: FloorRead,
  table: FloorTable,
  { order }: FloorGuest,
): string | null {
  const { t, i18n } = speech;
  if (order?.held !== true || (order.holding?.length ?? 0) === 0) return null;
  const items = floor.courses.find(({ course }) => course.id === table.courseId)?.items ?? [];
  const held = (order.holding ?? []).map((key) => ({
    key,
    item: items.find((one) => one.key === key),
  }));
  const minutes = held.find(({ item }) => item?.readyIn != null)?.item?.readyIn;

  return [
    held.map(({ key, item }) => heldItem(i18n.t, item, key)).join(', '),
    ...(minutes == null ? [] : [t('service.readyIn', { minutes })]),
    ...(order.choice == null ? [] : [t(`service.choice.${order.choice}`)]),
  ].join(' · ');
}

function Seat({
  floor,
  table,
  guest,
  flagged = false,
}: {
  floor: FloorRead;
  table: FloorTable;
  guest: FloorGuest;
  /** In the card of flagged guests, whose flags are said beside their name. */
  flagged?: boolean;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const stage = stageOf(speech, guest);
  const dishes = guest.order == null ? null : dishesOf(speech, guest.order);
  const held = flagged ? null : heldLine(speech, floor, table, guest);

  return (
    <View
      style={styles.seat}
      accessible
      accessibilityLabel={spoken([
        nameOf(speech, guest),
        guest.name != null && seatOf(speech, guest),
        ...(flagged ? flagsOf(speech, guest) : []),
        dishes,
        stage.word,
        held,
      ])}
      testID={`lead.opened.${flagged ? 'flag' : 'seat'}.${String(guest.seat)}`}
    >
      <View style={styles.seatHead}>
        <SeatDisc seat={guest.seat} />
        <View style={styles.seatName}>
          <NameSeat guest={guest} />
        </View>
        {flagged && <Flags guest={guest} />}
      </View>
      <FactTiles>
        {dishes != null && (
          <FactTile glyph="menu" label={t('menuPicks.dish')}>
            <Words size={15} line={1.3} weight="semibold">
              {dishes}
            </Words>
          </FactTile>
        )}
        <FactTile glyph="clock" label={storyWords(speech).stage}>
          <View style={styles.stage}>
            <StageDisc glyph={stage.glyph} colour={stage.colour} words={14} />
            <Words size={14} line={1.3} weight="semibold" style={styles.stageWord}>
              {stage.word}
            </Words>
          </View>
        </FactTile>
      </FactTiles>
      {held != null && (
        <Words size={14} line={1.35} ink={INK2} figures>
          {held}
        </Words>
      )}
    </View>
  );
}

function TrayRow({ waiter, plates, stage, paused }: FloorTable['trays'][number]) {
  const { t } = useSpeech();
  const name = waiter ?? t('service.unnamed');
  const count = t('service.floor.plates', { count: plates });
  const word = paused
    ? t('service.floor.trayPaused')
    : stage == null
      ? null
      : t(`service.stage.${stage}`);

  return (
    <View style={styles.tray} accessible accessibilityLabel={spoken([name, count, word])}>
      <Words size={15} line={1.3} weight="semibold">
        {name}
      </Words>
      <Words size={15} line={1.3} ink={INK2} figures>
        {count}
      </Words>
      {word != null && (
        <View style={styles.trayStage}>
          <StageDisc
            glyph={paused ? 'held' : COUNTS.onTray.glyph}
            colour={paused ? null : COUNTS.onTray.colour}
          />
          <Words size={14} line={1.3} weight="semibold">
            {word}
          </Words>
        </View>
      )}
    </View>
  );
}

function RequestsPress({ count, onPress }: { count: number; onPress: () => void }) {
  const { t } = useSpeech();
  const press = usePress();
  const ref = useLanding('requests');
  const side = useMarkSize(28);
  const mark = useMarkSize(16);

  return (
    <Pressable
      ref={ref}
      onPress={() => press(onPress)}
      style={({ pressed }) => [styles.requests, jewelFill('violet'), pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${t('service.floor.requests.title')}, ${t('service.floor.requests.open', { count })}`}
      testID="lead.opened.requests"
    >
      <View style={[styles.count, { minWidth: side, minHeight: side, borderRadius: side / 2 }]}>
        <Words size={16} line={1} weight="bold" ink={VIOLET} figures>
          {String(count)}
        </Words>
      </View>
      <Words size={15} line={1.2} weight="semibold" ink={tokens.colorInkOnDark}>
        {t('service.floor.requests.title')}
      </Words>
      <Mark name="chevron" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
    </Pressable>
  );
}

const RING = 148;
const PLATE = 76;
const DOT = 26;
const AROUND = 59;

/** The table from above: a seat for each guest in the colour of where their plate is. */
function SeatRing({ guests }: { guests: readonly FloorGuest[] }) {
  const speech = useSpeech();

  return (
    <View
      style={styles.ring}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.plate} />
      {guests.map((guest, at) => {
        const turn = (at / guests.length) * Math.PI * 2 - Math.PI / 2;
        const { seat } = stageOf(speech, guest);

        return (
          <View
            key={guest.id}
            style={[
              styles.dot,
              {
                left: RING / 2 + Math.cos(turn) * AROUND - DOT / 2,
                top: RING / 2 + Math.sin(turn) * AROUND - DOT / 2,
                backgroundColor: seat.backgroundColor,
              },
            ]}
          >
            <Words size={12} line={1} weight="bold" ink={seat.ink} figures allowFontScaling={false}>
              {String(guest.seat)}
            </Words>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  beside: {
    flex: 1,
    width: TABLE_BESIDE,
    borderLeftWidth: 1,
    borderLeftColor: BOARD.colorHairline,
    backgroundColor: BOARD.colorPage,
    boxShadow: '-20px 0 50px rgba(20,22,28,0.14)',
  },
  bar: {
    minHeight: 56,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: BOARD.colorHairline,
  },
  room: { flex: 1 },
  body: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 24 },
  all: { gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  names: { flex: 1, minWidth: 0, gap: 4 },
  ring: { width: RING, height: RING, flexShrink: 0 },
  plate: {
    position: 'absolute',
    left: (RING - PLATE) / 2,
    top: (RING - PLATE) / 2,
    width: PLATE,
    height: PLATE,
    borderRadius: PLATE / 2,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(20,22,28,0.04)',
  },
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requests: {
    alignSelf: 'flex-start',
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 16,
    borderRadius: 22,
  },
  count: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: tokens.colorCard,
  },
  pressed: { opacity: 0.8 },
  seat: { gap: 8, paddingVertical: 12 },
  seatHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  seatName: { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 0 },
  stage: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  stageWord: { flex: 1, minWidth: 0, paddingTop: 1 },
  tray: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
    paddingVertical: 4,
  },
  trayStage: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  onIt: { paddingHorizontal: 4 },
});
