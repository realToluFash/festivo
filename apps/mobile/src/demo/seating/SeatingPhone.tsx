import {
  type LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pastSides } from '../../components/bodyEdges.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { Row, RowList, TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { BodyTitle } from '../../components/Title.tsx';
import { PAGE_TITLE, pageTitle } from '../../components/topTitle.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  SEAT_BAR_ROOM,
  SeatBar,
  useSeatBarRoom,
  useSeatRefresh,
} from '../assistant/SeatProposal.tsx';
import { membersOf } from '../assistant/seatProposal.ts';
import { EventFrame, useFrameWord } from '../events/EventFrame.tsx';
import type { Shown as EventShown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import type { Action } from './SeatingActs.ts';
import {
  type ListTab,
  type Seating,
  editable,
  listed,
  litNow,
  namesLine,
  ofWords,
  partyWho,
  nobodyComing,
  sectionName,
  shapeWord,
  summaryLine,
  unseated,
  withoutCount,
  partyOf,
  requestOf,
} from './SeatingModel.ts';
import { Tray } from './SeatingPanel.tsx';
import { AccessRequests } from './SeatingRequests.tsx';
import { MessageBar, SeatIcon, Segments, SUNK, useSeatingFrameWords } from './SeatingParts.tsx';
import { RoomCard } from './SeatingRoom.tsx';
import { seatRow } from './SeatingGuest.tsx';
import { COMING, EVENT_NAME, type Item, KWAME, OFFLINE_AT } from './SeatingSample.ts';
import { Sheets, tile } from './SeatingSheets.tsx';
import { Overlays } from './SeatingTablet.tsx';
import { FailedView } from './SeatingViews.tsx';
import { W, say } from './SeatingWords.ts';
import { ShareCard, ShareOverlays } from '../shareTables/Sharing.tsx';

type Go = (action: Action) => void;

const TABS: readonly ListTab[] = ['With space', 'Full', 'All'];

function RowButton({
  m,
  label,
  name,
  on,
  onPress,
  testID,
}: {
  m: Seating;
  label: string;
  name: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const off = !editable(m);
  return (
    <Pressable
      onPress={onPress}
      disabled={m.offline}
      style={({ pressed }) => [
        styles.button,
        on ? styles.buttonOn : styles.buttonQuiet,
        off && styles.buttonOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${name}`}
      testID={testID}
    >
      <Text
        size={14}
        weight="semibold"
        accessible={false}
        style={off ? styles.off : on ? styles.onDark : undefined}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** At the accessibility sizes what ends the row goes under its line, as SectionHead does (sc-37693): 'n of m', then its buttons. */
function ListRow({ m, go, it, grown }: { m: Seating; go: Go; it: Item; grown: boolean }) {
  const picked = m.picked != null;
  const names = namesLine(it);
  const seats = (
    <RowButton
      m={m}
      label={W.seatsButton}
      name={it.name}
      on={false}
      onPress={() => go({ type: 'sheet', sheet: { kind: 'table', id: it.id } })}
      testID={picked ? `seating.row.${it.id}.seats` : `seating.row.${it.id}`}
    />
  );
  const of = (
    <Text size={14.5} weight="semibold" style={styles.figures}>
      {ofWords(it)}
    </Text>
  );
  const buttons = picked ? (
    <View style={styles.rowButtons}>
      <RowButton
        m={m}
        label={W.seatHere}
        name={it.name}
        on
        onPress={() => go({ type: 'seatAt', id: it.id })}
        testID={`seating.row.${it.id}`}
      />
      {seats}
    </View>
  ) : grown ? (
    <View style={styles.rowButtons}>{seats}</View>
  ) : undefined;
  return (
    <Row
      title={it.name}
      line={`${sectionName(m, it)} · ${shapeWord(it)}${names == null ? '' : `\n${names}`}`}
      lead={tile(m, it)}
      selected={m.lit.includes(it.id)}
      pad={11}
      below={
        grown ? (
          <View style={styles.under}>
            {of}
            {buttons}
          </View>
        ) : (
          buttons
        )
      }
      trail={
        grown ? undefined : (
          <View style={styles.trail}>
            {of}
            {!picked && seats}
          </View>
        )
      }
    />
  );
}

function Without({ m, go }: { m: Seating; go: Go }) {
  if (m.trayOpen || m.tray.length === 0) return <Tray m={m} go={go} chips={false} phone />;
  const rows = unseated(m);
  const n = withoutCount(m);
  return (
    <Row
      title={W.withoutSeat}
      line={rows.map((p) => say.party(partyWho(p), p.plus)).join(', ')}
      lead={
        <View style={styles.count}>
          <Text size={16} weight="bold" accessible={false} style={styles.accent}>
            {String(n)}
          </Text>
        </View>
      }
      opens
      onPress={() => go({ type: 'trayOpen' })}
      accessibilityLabel={`${W.withoutSeat}, ${n}`}
      accessibilityState={{ expanded: false }}
      testID="seating.without"
    />
  );
}

function GuestPage({ m, go }: { m: Seating; go: Go }) {
  const seated = m.guest === 'seat';
  return (
    <View style={styles.page}>
      <View>
        <Text size={30} weight="bold" accessibilityRole="header" style={styles.title}>
          {seated ? 'Kwame Mensah' : 'Marta Silva'}
        </Text>
        <Text size={15} weight="medium" style={styles.secondary}>
          {seated ? `${W.coming} · Friends · + 1` : `${W.coming} · Work`}
        </Text>
      </View>
      <View>
        <Text size={17} weight="bold" accessibilityRole="header">
          {W.seatBlock}
        </Text>
        {seatRow(m, go, seated ? KWAME : 'Marta Silva')}
      </View>
      <View>
        <Text size={17} weight="bold" accessibilityRole="header">
          {W.details}
        </Text>
        <RowList
          items={[
            { key: 'reply', row: <Row title={W.reply} value={W.coming} /> },
            { key: 'group', row: <Row title={W.group} value={seated ? 'Friends' : 'Work'} /> },
          ]}
        />
      </View>
    </View>
  );
}

/** The phone's offline band; with no plan there is nothing to change, so it only says how old what it shows is (#154509). */
function OfflineBand({ changes }: { changes: boolean }) {
  return (
    <View style={styles.band}>
      <View style={styles.bandHead}>
        <SeatIcon name="cloudoff" size={18} ink={tokens.colorInkSecondary} />
        <Text size={15} weight="semibold">
          {say.offline(OFFLINE_AT)}
        </Text>
      </View>
      {changes && (
        <Text size={14} weight="medium" style={[styles.secondary, styles.bandLine]}>
          {W.changesNeedConnection}
        </Text>
      )}
    </View>
  );
}

function Body({ m, go }: { m: Seating; go: Go }) {
  const { fontScale } = useWindowDimensions();
  const words = useSeatingFrameWords();
  if (m.load === 'loading')
    return (
      <View style={styles.page} accessible accessibilityLabel={W.loading}>
        {[20, 236, 64, 44, 72, 72, 72].map((h, i) => (
          <View key={i} style={[styles.shape, { height: h }]} />
        ))}
      </View>
    );
  if (m.load === 'failed')
    return (
      <View style={styles.failed}>
        <FailedView onTry={() => go({ type: 'retry' })} />
      </View>
    );
  if (m.load !== 'ready')
    return (
      <View style={styles.noPlan}>
        {m.offline && <OfflineBand changes={false} />}
        <View style={styles.laptop}>
          <Glyph name="laptop" size={26} ink={tokens.colorInkSecondary} weight={1.9} />
        </View>
        <Text size={17} weight="semibold" style={styles.noPlanText}>
          {W.noPlanPhone}
        </Text>
      </View>
    );
  const grown = atAccessibilitySizes(fontScale);
  const lit = litNow(m);
  return (
    <View style={styles.page}>
      {m.offline && <OfflineBand changes />}
      <View style={styles.summary}>
        <Text size={15} weight="semibold" style={[styles.grow, styles.figures]}>
          {summaryLine(m, nobodyComing(m) ? 0 : COMING, words.summary)}
        </Text>
        <TextAction
          label={words.print}
          onPress={() => go({ type: 'sheet', sheet: { kind: 'print' } })}
          testID="seating.print.open"
        />
      </View>
      {m.readOnly && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {W.readOnly}
        </Text>
      )}
      <ShareCard m={m} place="phone" />
      <RoomCard m={m} lit={lit} />
      <Without m={m} go={go} />
      <Segments
        items={TABS.map((tab) => ({ key: tab, label: say.tab(tab, listed(m.items, tab).length) }))}
        on={m.listTab}
        onPick={(tab) => go({ type: 'listTab', tab })}
        stacked={grown}
        testID="seating.listTab"
      />
      <RowList
        items={listed(m.items, m.listTab).map((it) => ({
          key: it.id,
          inset: 52,
          selected: m.lit.includes(it.id),
          row: <ListRow m={m} go={go} it={it} grown={grown} />,
        }))}
      />
    </View>
  );
}

/** Seating on the iPhone (sc-4027): under More, the summary line, the room card to find a table, Without a seat, then the List. */
export function SeatingPhone({
  m,
  go,
  event,
  now,
  more,
  onMore,
  onArea,
}: {
  m: Seating;
  go: Go;
  event: EventShown;
  now: Date;
  more: boolean;
  onMore: (open: boolean) => void;
  onArea: (area: AreaKey) => void;
}) {
  const insets = useSafeAreaInsets();
  const frameWord = useFrameWord();
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const guest = m.guest != null;
  const picked = partyOf(m, m.picked);
  const asks = picked != null && membersOf(picked).some((who) => requestOf(m, who) != null);
  const { fontScale, height } = useWindowDimensions();
  const barInPage = atAccessibilitySizes(fontScale);
  const barRoom = useSeatBarRoom();
  const barFoot = barInPage ? 0 : barRoom;
  const pinnedBar = m.bar != null && (
    <MessageBar
      bar={m.bar}
      onUndo={() => go({ type: 'undo' })}
      onCancel={() => go({ type: 'cancelPick' })}
      onCentre={() => undefined}
      onStop={() => undefined}
      under={
        picked != null &&
        asks && (
          <ScrollView
            style={[styles.asked, !barInPage && { maxHeight: height * 0.4 }]}
            scrollEnabled={!barInPage}
            contentContainerStyle={styles.askedWords}
            testID="seating.bar.asked"
          >
            <AccessRequests m={m} people={membersOf(picked)} testID="seating.asked" />
          </ScrollView>
        )
      }
      testID="seating.bar"
    />
  );
  const seatRefresh = useSeatRefresh();
  const [undoHeight, setUndoHeight] = useState(0);
  const undoRoom =
    m.bar == null || guest ? 0 : Math.max(SEAT_BAR_ROOM, undoHeight + tokens.spaceSm);
  const undoMeasured = (event: LayoutChangeEvent) =>
    setUndoHeight(Math.ceil(event.nativeEvent.layout.height));
  const refresh = (
    <RefreshControl
      refreshing={m.refreshing}
      onRefresh={() => go({ type: 'refresh' })}
      tintColor={tokens.colorInkSecondary}
    />
  );
  return (
    <EventFrame
      event={event}
      now={now}
      area={guest ? 'guests' : 'seating'}
      onArea={onArea}
      more={more}
      onMore={onMore}
      fill
      phoneBack={guest ? { label: W.guests, onPress: () => onArea('guests') } : undefined}
      besideBack={guest ? undefined : seatRefresh.besideBack}
      overlay={
        <>
          <Sheets m={m} go={go} />
          <Overlays m={m} go={go} />
          <ShareOverlays m={m} />
          {!guest && !barInPage && (
            <View style={[StyleSheet.absoluteFill, pastSides(0, insets)]} pointerEvents="box-none">
              <SeatBar
                bottom={foot + PHONE_TAB_BAR + tokens.spaceSm + undoRoom}
                side={tokens.spaceXxl}
              />
            </View>
          )}
          {m.bar != null && !guest && (
            <View
              style={[
                styles.pinned,
                pastSides(tokens.spaceXl, insets),
                { bottom: foot + PHONE_TAB_BAR + tokens.spaceSm },
              ]}
              onLayout={undoMeasured}
            >
              {barInPage && asks ? (
                <ScrollView
                  style={[styles.barScroll, { maxHeight: height * 0.5 }]}
                  testID="seating.bar.scroll"
                >
                  {pinnedBar}
                </ScrollView>
              ) : (
                pinnedBar
              )}
            </View>
          )}
        </>
      }
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingBottom:
              foot +
              PHONE_TAB_BAR +
              tokens.space6xl * 2 +
              barFoot +
              (barFoot > 0 || asks ? undoRoom : 0),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={guest ? undefined : refresh}
      >
        {guest ? (
          <GuestPage m={m} go={go} />
        ) : (
          <>
            {/* First, so the plan's bar never covers it at the largest text (qa3's #193609). */}
            {seatRefresh.control}
            <View>
              <BodyTitle size={PAGE_TITLE} accessibilityRole="header" style={pageTitle}>
                {frameWord('seating')}
              </BodyTitle>
              <Text size={15} weight="medium" style={styles.secondary}>
                {event.name || EVENT_NAME}
              </Text>
            </View>
            {seatRefresh.ownLine}
            {barInPage && <SeatBar inPage />}
            <Body m={m} go={go} />
          </>
        )}
      </ScrollView>
    </EventFrame>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  onDark: { color: tokens.colorInkOnDark },
  off: { color: tokens.colorInkTertiary },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  scroll: { paddingHorizontal: tokens.spaceXxl, paddingTop: 14, gap: 14 },
  title: { letterSpacing: 30 * -0.02, lineHeight: 34 },
  page: { gap: 14 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  trail: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  button: {
    minHeight: tokens.sizeHitPhonePrimary,
    paddingHorizontal: 14,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
    justifyContent: 'center',
  },
  barScroll: { borderRadius: tokens.spaceXl },
  asked: { flexBasis: '100%', paddingLeft: 30 },
  askedWords: { paddingTop: tokens.spaceXxs, paddingBottom: tokens.spaceXl },
  under: { gap: tokens.spaceXxs, paddingTop: tokens.spaceXxs },
  rowButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
  },
  buttonOn: { backgroundColor: tokens.colorAccent },
  buttonQuiet: { backgroundColor: tokens.colorInset },
  buttonOff: { backgroundColor: SUNK },
  count: {
    width: 40,
    height: 40,
    borderRadius: tokens.spaceLg,
    backgroundColor: tokens.colorAccentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinned: { position: 'absolute' },
  shape: { borderRadius: 14, backgroundColor: SUNK },
  failed: { minHeight: 360 },
  noPlan: { gap: 14, paddingTop: tokens.spaceSm },
  laptop: {
    width: 56,
    height: 56,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noPlanText: { lineHeight: 17 * 1.4 },
  band: {
    gap: 2,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: tokens.spaceXl,
    backgroundColor: SUNK,
  },
  bandHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  bandLine: { paddingLeft: 26, lineHeight: 14 * 1.4 },
});
