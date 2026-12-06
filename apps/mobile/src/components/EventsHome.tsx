import type { ListedEvent } from '@soirely/api-client';
import {
  type Choice,
  type EventsFilters,
  type EventsTab,
  type GuestTile,
  eventsHome,
  eventsOfTile,
  guestTilesOf,
  numberFormat,
  shownPhase,
  tileNoneOf,
} from '@soirely/domain';
import { useContext, useState } from 'react';
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
import { summaryWords } from '../kit/eventsHome.ts';
import {
  type CardStep,
  type StepAction,
  type Shown,
  howSoon,
  listEventOf,
  rowLine,
  rowTag,
  shownEvent,
} from '../kit/eventsList.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { TILE, TILES_GAP, tileRoom, tileWidth, tilesStacked } from '../layout/guestTilesFit.ts';
import { atAccessibilitySizes, lineStart, piecesIn } from '../layout/textSize.ts';
import { type LayoutKind } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { EventCard } from './EventCard.tsx';
import { EventGuestLine } from './EventGuestLine.tsx';
import { EventThumb } from './EventThumb.tsx';
import { Glyph } from './Glyph.tsx';
import { Text, TitleCap } from './Text.tsx';
import { CappedWholeWords, MeasuredWords } from './Title.tsx';
import {
  EmptyNote,
  EventsEmptyTab,
  EventsSummaryLine,
  EventsTabs,
  Said,
  SaidLine,
} from './EventsList.tsx';
import { EventsResults } from './EventsSearch.tsx';
import { Notice } from './Notice.tsx';
import { Row, RowList, TextAction } from './SummaryRows.tsx';

export interface HomeLoad {
  unfinished: ListedEvent[];
  past: ListedEvent[];
  pastTotal: number;
  pastPages: number;
  at: Date;
}

/** Each tab's events as Events draws them: Upcoming holds what is happening now first (sc-22103). */
function useEventsHome(load: HomeLoad) {
  const now = useServerNow();
  const grouped = eventsHome(load, now, dateLocale());
  const shown = (events: readonly ListedEvent[]) =>
    events.map((event) => shownEvent(listEventOf(event), shownPhase(event, load.at, now)));

  return {
    now,
    grouped,
    counted: shown(load.unfinished),
    tabs: {
      upcoming: shown([...grouped.happeningNow, ...grouped.upcoming]),
      drafts: shown(grouped.drafts),
      past: shown(grouped.past),
    } satisfies Record<EventsTab, Shown[]>,
  };
}

function eventTestID(event: Shown) {
  return event.phase === 'happening_now' ? `events.now.${event.id}` : `events.row.${event.id}`;
}

/** The line under Events' title: only the counts that are not 0, and none on a first visit (sc-22103). */
export function EventsSummary({ load }: { load: HomeLoad }) {
  const { t } = useTranslation();
  const { grouped } = useEventsHome(load);
  const summary = summaryWords(
    {
      happeningNow: grouped.happeningNow.length,
      upcoming: grouped.upcoming.length,
      drafts: grouped.drafts.length,
    },
    t,
  );

  return summary == null ? null : <EventsSummaryLine words={summary} />;
}

const TILE_WORDS: Record<GuestTile, { name: string; reads: string; shown: string }> = {
  invited: {
    name: 'eventsScreen.tileInvited',
    reads: 'eventsScreen.tileInvitedReads',
    shown: 'eventsScreen.tileInvitedShown',
  },
  replied: {
    name: 'eventsScreen.tileReplied',
    reads: 'eventsScreen.tileRepliedReads',
    shown: 'eventsScreen.tileRepliedShown',
  },
};

/** Why a chosen tile shows no event (sc-124053). */
const TILE_NONE: Record<GuestTile, { title: string; line: string }> = {
  invited: {
    title: 'eventsScreen.tileNoneInvitedTitle',
    line: 'eventsScreen.tileNoneInvitedLine',
  },
  replied: {
    title: 'eventsScreen.tileNoneRepliedTitle',
    line: 'eventsScreen.tileNoneRepliedLine',
  },
};

/** Events' two tiles (sc-23284): the organisation's counted events, whatever the tab, search or filter; each a toggle that narrows Events to the events it counts. */
export function EventsGuestTiles({
  load,
  chosen,
  onTile,
}: {
  load: HomeLoad;
  chosen: GuestTile | null;
  onTile: (tile: GuestTile) => void;
}) {
  const { t, i18n } = useTranslation();
  const { counted } = useEventsHome(load);
  if (!counted.some((event) => event.guests != null)) return null;

  const tiles = guestTilesOf(counted);
  const figure = numberFormat(i18n.language);
  const shown: readonly ShownTile[] = [
    {
      id: 'invited',
      name: t(TILE_WORDS.invited.name),
      figure: figure.format(tiles.invited),
      line: t('guestList.countComing', { count: tiles.coming }),
    },
    {
      id: 'replied',
      name: t(TILE_WORDS.replied.name),
      figure: figure.format(tiles.replied),
      line: t('guestList.havent', { count: tiles.notReplied }),
    },
  ];

  return <GuestTiles shown={shown} chosen={chosen} onTile={onTile} />;
}

interface ShownTile {
  id: GuestTile;
  name: string;
  figure: string;
  line: string;
}

/** sc-131078: from the accessibility sizes, once a word in either tile would not fit whole side by side, both stand one above the other at the page's width, and a word still too wide steps its own label down. */
function GuestTiles({
  shown,
  chosen,
  onTile,
}: {
  shown: readonly ShownTile[];
  chosen: GuestTile | null;
  onTile: (tile: GuestTile) => void;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap) ?? Infinity;
  const grown = atAccessibilitySizes(fontScale);
  const [room, setRoom] = useState(0);
  const names = useDrawnWidths(
    shown.map((one) => one.name),
    TILE.name,
    lineStart(TILE.name, fontScale, cap, Infinity),
    'semibold',
  );
  const lines = useDrawnWidths(
    shown.map((one) => one.line),
    TILE.line,
    lineStart(TILE.line, fontScale, cap, Infinity),
    'medium',
    styles.figures,
  );
  const figures = useDrawnWidths(
    shown.map((one) => one.figure),
    TILE.figure,
    lineStart(TILE.figure, fontScale, cap, Infinity),
    'bold',
    styles.figures,
  );
  const ready = !grown || (room > 0 && names.ready && lines.ready && figures.ready);
  const stacked =
    grown &&
    ready &&
    tilesStacked(
      fontScale,
      room,
      shown.map((one) => ({
        name: names.widest(one.name),
        line: lines.widest(one.line),
        figure: figures.widest(one.figure),
      })),
    );
  const inTile = tileRoom(tileWidth(room, stacked));

  return (
    <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      {grown && (
        <>
          {names.measure}
          {lines.measure}
          {figures.measure}
        </>
      )}
      <View
        style={[styles.tiles, stacked && styles.tilesStacked, !ready && styles.waiting]}
        testID="events.guests"
      >
        {shown.map((one) => {
          const on = chosen === one.id;

          return (
            <Pressable
              key={one.id}
              style={({ pressed }) => [
                styles.tile,
                stacked && styles.tileWhole,
                on && styles.tileOn,
                pressed && styles.pressed,
              ]}
              onPress={() => onTile(one.id)}
              accessibilityRole="togglebutton"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t(TILE_WORDS[one.id].reads, {
                figure: one.figure,
                line: one.line,
              })}
              testID={`events.guests.${one.id}`}
            >
              <View style={styles.tileName}>
                <TileWords
                  grown={grown}
                  size={TILE.name}
                  room={inTile.name}
                  weight="semibold"
                  style={[styles.secondary, styles.grow]}
                >
                  {one.name}
                </TileWords>
                {/* Drawn unseen until chosen, so choosing a tile never moves a word of its name. */}
                <View
                  style={!on && styles.tickKept}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  testID={on ? `events.guests.${one.id}.tick` : undefined}
                >
                  <Glyph name="tick" size={TILE.tick} ink={tokens.colorAccentText} weight={2.6} />
                </View>
              </View>
              <TileWords
                grown={grown}
                size={TILE.figure}
                room={inTile.inside}
                weight="bold"
                line={FIGURE_LINE}
                style={styles.figures}
                mainLine={styles.tileFigure}
              >
                {one.figure}
              </TileWords>
              <TileWords
                grown={grown}
                size={TILE.line}
                room={inTile.inside}
                weight="medium"
                line={TILE_LINE}
                style={[styles.secondary, styles.figures]}
                mainLine={styles.tileLine}
              >
                {one.line}
              </TileWords>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const FIGURE_LINE = 1.15;
const TILE_LINE = 1.45;

/** A tile's label: main's text below the accessibility sizes; from them on, stepped down alone rather than break a word in its `room`, never under main's size. */
function TileWords({
  grown,
  size,
  room,
  weight,
  line,
  style,
  mainLine,
  children,
}: {
  grown: boolean;
  size: number;
  room: number;
  weight: 'medium' | 'semibold' | 'bold';
  line?: number;
  style: StyleProp<TextStyle>;
  /** Main's fixed line height, which a stepped-down label leaves for one whole at its drawn size. */
  mainLine?: StyleProp<TextStyle>;
  children: string;
}) {
  if (!grown) {
    return (
      <Text size={size} weight={weight} style={[style, mainLine]}>
        {children}
      </Text>
    );
  }

  return (
    <CappedWholeWords
      size={size}
      weight={weight}
      room={room}
      breakAfterHyphens
      line={line}
      style={style}
    >
      {children}
    </CappedWholeWords>
  );
}

/** Each piece of `texts` measured hidden as drawn at `start`, and a text's widest piece there. */
function useDrawnWidths(
  texts: readonly string[],
  size: number,
  start: number,
  weight: 'medium' | 'semibold' | 'bold',
  style?: StyleProp<TextStyle>,
) {
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const pieces = piecesIn(texts, Platform.OS);
  const at = (piece: string) => measured[`${start}|${piece}`];

  return {
    ready: pieces.every((piece) => at(piece) != null),
    widest: (text: string) =>
      Math.max(0, ...piecesIn([text], Platform.OS).map((piece) => at(piece) ?? 0)),
    measure: (
      <MeasuredWords
        words={pieces}
        size={size}
        weight={weight}
        style={style ?? null}
        maxFontSizeMultiplier={start / size}
        onWidth={(piece, width) => {
          const key = `${start}|${piece}`;
          setMeasured((now) => (now[key] === width ? now : { ...now, [key]: width }));
        }}
      />
    ),
  };
}

/** Events as its demo draws it (sc-30413): the tabs, the soonest event as the card, then its rows; Past ten at a time. */
export function EventsHome({
  kind,
  load,
  tab,
  onTab,
  onOpen,
  onFigure,
  takes,
  onStep,
  more,
  shown,
  onShowMore,
  tile,
  onClearTile,
}: {
  kind: LayoutKind;
  load: HomeLoad;
  tab: EventsTab;
  onTab: (tab: EventsTab) => void;
  /** Opened from Happening now, Back returns to the tab that was showing. */
  onOpen: (id: string, fromHappeningNow: boolean) => void;
  /** A figure on an event's guest line, opening its Guests on that choice (sc-3786). */
  onFigure: (id: string, filter: Choice) => void;
  /** Whether the card's step is offered, by the event's own permissions as its page reads them (sc-108830). */
  takes: (id: string, action: StepAction) => boolean;
  onStep: (event: Shown, step: Extract<CardStep, { kind: 'button' }>) => void;
  more: 'idle' | 'loading' | 'failed';
  shown: string | null;
  onShowMore: () => void;
  /** The chosen tile, whose events show in the tabs' place (sc-23284). */
  tile: GuestTile | null;
  onClearTile: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { grouped, tabs, counted, now } = useEventsHome(load);
  const wide = kind !== 'phone';
  const counts: Record<EventsTab, number> = {
    upcoming: tabs.upcoming.length,
    drafts: tabs.drafts.length,
    past: grouped.pastCount,
  };
  const events = tabs[tab];
  const card = tab === 'past' ? null : (events[0] ?? null);
  const rows = tab === 'past' ? events : events.slice(1);
  const open = (event: Shown) => onOpen(event.id, event.phase === 'happening_now');
  const row = (event: Shown) => ({
    key: event.id,
    inset: 60,
    row: (
      <View>
        <Row
          title={event.name}
          line={rowLine(event, now, locale, t)}
          lead={<EventThumb event={event} />}
          tag={rowTag(event, false, t)}
          value={wide ? (howSoon(event, now, t) ?? undefined) : undefined}
          opens
          onPress={() => open(event)}
          testID={eventTestID(event)}
        />
        <EventGuestLine event={event} inset={60} onOpen={(filter) => onFigure(event.id, filter)} />
      </View>
    ),
  });

  if (tile != null) {
    const tileEvents = eventsOfTile(tile, tabs.upcoming);
    const tiles = guestTilesOf(counted);
    const none = tileNoneOf(tile, tileEvents.length, tiles.invited);

    return (
      <View style={styles.blocks}>
        <View style={styles.tileShown}>
          <Text
            size={14}
            weight="medium"
            style={[styles.secondary, styles.figures, styles.grow]}
            testID="events.guests.shown"
          >
            {t(TILE_WORDS[tile].shown, {
              shown: tileEvents.length,
              total: tiles.events,
            })}
          </Text>
          <TextAction
            label={t('eventsScreen.tileClear')}
            onPress={onClearTile}
            testID="events.guests.clear"
          />
        </View>
        {none != null ? (
          <EmptyNote
            title={t(TILE_NONE[none].title)}
            line={t(TILE_NONE[none].line)}
            testID="events.guests.none"
          />
        ) : (
          <RowList items={tileEvents.map(row)} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.blocks}>
      <EventsTabs tab={tab} counts={counts} onTab={onTab} />
      {events.length === 0 && <EventsEmptyTab tab={tab} />}
      {card != null && (
        <View>
          <EventCard
            event={card}
            now={now}
            locale={locale}
            wide={wide}
            onOpen={() => open(card)}
            takes={(action) => takes(card.id, action)}
            onStep={(step) => onStep(card, step)}
            testID="events.card"
            openTestID={eventTestID(card)}
          />
          <EventGuestLine event={card} inset={0} onOpen={(filter) => onFigure(card.id, filter)} />
        </View>
      )}
      {rows.length > 0 && <RowList items={rows.map(row)} />}
      {tab === 'past' && grouped.past.length < grouped.pastCount && (
        <TextAction
          label={more === 'loading' ? t('eventsScreen.showingMore') : t('eventsScreen.showMore')}
          onPress={more === 'loading' ? () => undefined : onShowMore}
          testID="events.past.more"
        />
      )}
      {tab === 'past' && more === 'failed' && (
        <Notice
          tone="broken"
          mark={tokens.marks.broken.glyph}
          body={t('eventsScreen.moreFailed')}
          announce
        />
      )}
      {tab === 'past' && shown != null && <Said key={shown} words={shown} />}
      {counts[tab] > 0 && (
        <SaidLine words={t('eventsScreen.footer', { count: counts[tab] })} testID="events.footer" />
      )}
    </View>
  );
}

export interface FoundLoad {
  unfinished: ListedEvent[];
  past: ListedEvent[];
  at: Date;
}

/** While something is searched or filtered: one set of results, Upcoming, Drafts and Past, each row saying its phase (sc-30302). */
export function EventsFound({
  kind,
  found,
  typed,
  filters,
  onOpen,
  onFigure,
  onClearSearch,
  onClearFilters,
}: {
  kind: LayoutKind;
  found: FoundLoad;
  typed: string;
  filters: EventsFilters;
  onOpen: (id: string, fromHappeningNow: boolean) => void;
  onFigure: (id: string, filter: Choice) => void;
  onClearSearch: () => void;
  onClearFilters: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { tabs, now } = useEventsHome({ ...found, pastTotal: found.past.length, pastPages: 1 });
  const wide = kind !== 'phone';

  return (
    <EventsResults
      typed={typed}
      filters={filters}
      locale={locale}
      onClearSearch={onClearSearch}
      onClearFilters={onClearFilters}
      groups={(['upcoming', 'drafts', 'past'] as const).map((tab) => ({
        tab,
        count: tabs[tab].length,
        rows: (
          <RowList
            items={tabs[tab].map((event) => ({
              key: event.id,
              inset: 60,
              row: (
                <View>
                  <Row
                    title={event.name}
                    line={rowLine(event, now, locale, t)}
                    lead={<EventThumb event={event} />}
                    tag={rowTag(event, true, t)}
                    value={wide ? (howSoon(event, now, t) ?? undefined) : undefined}
                    opens
                    onPress={() => onOpen(event.id, event.phase === 'happening_now')}
                    testID={eventTestID(event)}
                  />
                  <EventGuestLine
                    event={event}
                    inset={60}
                    onOpen={(filter) => onFigure(event.id, filter)}
                  />
                </View>
              ),
            }))}
          />
        ),
      }))}
    />
  );
}

const styles = StyleSheet.create({
  blocks: { gap: 18 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
  tiles: { flexDirection: 'row', gap: TILES_GAP },
  tilesStacked: { flexDirection: 'column' },
  tileWhole: { flex: 0 },
  tickKept: { opacity: 0 },
  waiting: { opacity: 0 },
  tile: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spaceHair,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  tileOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  tileName: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  tileFigure: { lineHeight: TILE.figure * FIGURE_LINE },
  tileLine: { lineHeight: TILE.line * TILE_LINE },
  tileShown: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
});
