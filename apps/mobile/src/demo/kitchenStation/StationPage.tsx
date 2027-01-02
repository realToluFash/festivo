import { type ReactNode, type Ref, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import {
  type StationItemLine,
  type StationTray,
  type StationView,
  topOfHere,
} from '../../kit/kitchenStation.ts';
import { tokens } from '../../theme/tokens.ts';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import {
  AtFirstLine,
  Mark,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { BAR_MOST, FreshLine, TopLine } from '../serviceNext/NextHead.tsx';
import { Card, Hair, INK2, Tag, useLanding } from '../serviceNext/NextKit.tsx';
import { type ListHandle, NextList } from '../serviceNext/NextList.tsx';
import { hourOf, spoken } from '../serviceNext/nextWords.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { DishCard, partOfDish } from './DishCard.tsx';
import { FacedTray, partOfTray } from './FacedTray.tsx';
import { Guarded, type HeldHandle, Holds, Part } from './HeldList.tsx';
import { KeptRoom } from './KeptRoom.tsx';
import type { StationActs } from './stationActs.ts';
import { TARIQ, stationsFor } from './stationEvening.ts';
import { PickStation, Tools } from './StationSheets.tsx';
import { Chip, EmptyLine, NothingFired, SectionHead, TintPress, useIPad } from './StationKit.tsx';
import type { Now } from './stationNow.ts';
import type { Reading } from './stationStates.ts';
import { dishName, movedLine, refusalLine, stationsNamed } from './stationWords.ts';

const SIDE_DISHES = 400;
const GUTTER = { phone: 20, upright: 32, side: 28 } as const;
const COLUMNS = 24;
const FOOT = 40;

export interface PageProps {
  now: Now;
  view: StationView;
  reading: Reading;
  /** The dish last pressed. */
  worked: string | null;
  acts: StationActs;
  /** Whether a question or a sheet is over it: then it takes no press, from a finger or a key. */
  covered: boolean;
  /** Goes up by one with each question put away: what it uncovers waits for a new press. */
  asks: number;
  /** Goes up by one with each jump of the dishes' list: what it brings under a finger waits too. */
  jumps: number;
  /** What the page opens at, if not its top. */
  startAt: string | null;
  control: ReactNode;
  list: RefObject<ListHandle | null>;
  dishes: Ref<HeldHandle>;
}

/** A kitchen station: the trays here as they are faced, what is left to dish, and what is on its way. */
export function StationPage(props: PageProps) {
  const { now, view, reading, worked, acts, covered, asks, jumps, startAt } = props;
  const { control, list, dishes } = props;
  const speech = useSpeech();
  const { t } = speech;
  const layout = useShellLayout();
  const side = layout === 'landscape';
  const phone = layout === 'phone';
  const insets = useSafeAreaInsets();
  const stacked = useStacked();
  const read = reading === 'read';
  const pass = read && view.pass;
  const first = view.here[0]?.tray;
  const held = first == null || first.paused ? null : partOfTray(first.id);
  const pairs = phone || side || stacked ? null : inPairs(view.left);
  const gutter = phone ? GUTTER.phone : side ? GUTTER.side : GUTTER.upright;
  const foot = insets.bottom + (phone ? FOOT / 2 : 0) + FOOT / 2;

  const head = (
    <View style={styles.head}>
      <StationHead {...{ now, view, reading }} />
      {reading === 'opening' && <Opening />}
      {reading === 'failed' && <Failed onRetry={acts.retry} />}
      {(reading === 'floorOnly' || reading === 'notYours') && (
        <NotOpen floor={reading === 'floorOnly'} onBack={acts.back} />
      )}
      {read && <MovedNotice now={now} />}
      {pass && <Tools {...{ now, acts }} off={view.here.length === 0} />}
    </View>
  );
  const here = <Here {...{ view, now, acts }} />;
  const left = <Left {...{ view, now, worked, acts, pairs }} />;
  const heading = !view.pass && <Heading view={view} />;
  const nothing = <NothingFired {...twoSentences(t('station.empty.noCourse'))} />;
  const pick = reading === 'noStation' && <PickStation now={now} onOpen={acts.openStation} />;
  const top = (
    <TopLine
      back={t(now.you === TARIQ ? 'myNight.title' : 'eventNav.overview')}
      onBack={acts.back}
      control={
        <View style={styles.tools}>
          {!phone && control}
          {(read || reading === 'opening') && (
            <TintPress
              label={t('station.listTitle')}
              glyph="updown"
              tall={40}
              most={BAR_MOST}
              lands="tool.stations"
              onPress={() => acts.open('stations')}
              testID="station.list"
            />
          )}
        </View>
      }
      gutter={gutter}
      testID="station.back"
    />
  );

  if (side && read && view.fired)
    return (
      <Guarded changes={asks} shut={covered} style={[styles.page, { paddingTop: insets.top }]}>
        {top}
        <View style={styles.sideHead}>{head}</View>
        <View style={styles.columns}>
          <NextList
            ref={list}
            foot={foot}
            style={styles.grow}
            content={styles.hereColumn}
            testID="station.here"
          >
            <Holds first={held} worked={null} startAt={startAt} style={styles.sections}>
              {here}
            </Holds>
          </NextList>
          <Guarded changes={jumps} style={styles.dishesRoom}>
            <NextList
              foot={foot}
              style={styles.grow}
              content={styles.dishesColumn}
              testID="station.left"
            >
              <Holds
                ref={dishes}
                worked={worked == null ? null : partOfDish(worked)}
                startAt={startAt}
                style={styles.sections}
              >
                {left}
                {heading}
              </Holds>
            </NextList>
          </Guarded>
        </View>
      </Guarded>
    );

  return (
    <Guarded changes={asks} shut={covered} style={[styles.page, { paddingTop: insets.top }]}>
      {top}
      <Guarded changes={jumps} style={styles.grow}>
        <NextList
          ref={list}
          foot={foot}
          style={styles.grow}
          content={[styles.column, { paddingHorizontal: gutter }]}
          testID="station.page"
        >
          <Holds
            ref={dishes}
            first={held}
            worked={worked == null ? null : partOfDish(worked)}
            rows={pairs == null ? [] : pairs.map((row) => row.map(({ key }) => partOfDish(key)))}
            startAt={startAt}
            style={styles.sections}
          >
            <Part name="head">{head}</Part>
            {pick}
            {read && !view.fired && nothing}
            {read && view.fired && (
              <>
                {here}
                {left}
                {heading}
              </>
            )}
          </Holds>
        </NextList>
      </Guarded>
      {phone && control != null && (
        <View style={[styles.demo, { bottom: Math.max(4, insets.bottom - 30) }]}>{control}</View>
      )}
    </Guarded>
  );
}

const inPairs = <T,>(all: readonly T[]): T[][] =>
  all.flatMap((one, index) => (index % 2 === 0 ? [[one, ...all.slice(index + 1, index + 2)]] : []));

/** The app says it in one line; a card of its own gives its first sentence the title's place. */
function twoSentences(words: string): { title: string; line: string } {
  const end = words.indexOf('. ');

  return end < 0
    ? { title: words, line: '' }
    : { title: words.slice(0, end), line: words.slice(end + 2) };
}

function StationHead({ now, view, reading }: Pick<PageProps, 'now' | 'view' | 'reading'>) {
  const speech = useSpeech();
  const { t } = speech;
  const title = useLanding('title');
  const big = useIPad();
  const picks = reading === 'noStation';
  const read = reading === 'read';
  const { event } = stationsFor(now.you, now.assigned);

  return (
    <View style={styles.names}>
      <Words size={13} weight="semibold" ink={INK2} accessible>
        {event}
      </Words>
      <View style={styles.titleLine}>
        {reading === 'opening' ? (
          <View style={[styles.bone, styles.boneTitle]} />
        ) : (
          <Wording
            ref={title}
            size={big ? 34 : 28}
            line={1.1}
            weight="bold"
            tracking={-0.02}
            accessible
            heading
          >
            {picks
              ? t('station.pickTitle')
              : read
                ? stationsNamed(speech, now.stations)
                : t('station.wayIn.title')}
          </Wording>
        )}
      </View>
      {(read || picks) && (
        <Words size={big ? 17 : 15} ink={INK2} accessible>
          {picks
            ? t('station.pickLine', { you: now.you })
            : `${now.you} · ${view.latest ?? t('station.noCourseFired')}`}
        </Words>
      )}
      {(read || picks) && (
        <KeptRoom style={styles.freshRoom}>
          <FreshLine now={now} notStarted={view.latest == null} testID="station" />
        </KeptRoom>
      )}
    </View>
  );
}

function MovedNotice({ now }: { now: Now }) {
  const words = movedLine(useSpeech(), now);
  useReadOut(words);
  if (words == null) return null;

  return <NoticeCard look="sapphire" glyph="person" title={words} testID="station.moved" />;
}

function Here({ view, now, acts }: { view: StationView; now: Now; acts: StationActs }) {
  const { t } = useSpeech();
  const count = view.here.length;
  const { arrivedFirst } = topOfHere(view.here);

  return (
    <View style={styles.section}>
      <Part name="section.here">
        <SectionHead
          section="here"
          title={t('station.asYouFace')}
          count={count === 0 ? null : `${count}`}
          said={t('station.traysHere', { count })}
        />
      </Part>
      <View style={styles.cards}>
        {view.here.map(({ tray, faced }, index) => (
          <Part key={tray.id} name={partOfTray(tray.id)}>
            <FacedTray
              {...{ tray, faced }}
              arrivedFirst={arrivedFirst && index === 0}
              pass={view.pass}
              record={now.record}
              onPrint={() => acts.print([tray.id])}
            />
          </Part>
        ))}
        {count === 0 && (
          <Part name="empty.here">
            <EmptyLine glyph="inbox" words={t('station.empty.noTray')} />
          </Part>
        )}
      </View>
    </View>
  );
}

function Left({
  view,
  now,
  worked,
  acts,
  pairs,
}: {
  view: StationView;
  now: Now;
  worked: string | null;
  acts: StationActs;
  pairs: StationItemLine[][] | null;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const card = (line: StationItemLine) => (
    <Part key={line.key} name={partOfDish(line.key)} style={pairs != null && styles.grow}>
      <DishCard {...{ now, line, worked, acts }} />
    </Part>
  );

  return (
    <View style={styles.section}>
      <Part name="section.left">
        <SectionHead section="left" title={t('station.leftToDish')} />
      </Part>
      <View style={styles.cards}>
        {now.box.length > 0 && (
          <Part name="box">
            <NotSentBox {...{ now, acts }} />
          </Part>
        )}
        {pairs == null
          ? view.left.map(card)
          : pairs.map((row) => (
              <View key={row[0]?.key} style={styles.pair}>
                {row.map(card)}
                {row.length === 1 && <View style={styles.grow} />}
              </View>
            ))}
        {view.left.length === 0 && (
          <Part name="empty.left">
            <EmptyLine
              glyph="menu"
              words={t('station.empty.noItem', { station: stationsNamed(speech, now.stations) })}
            />
          </Part>
        )}
      </View>
    </View>
  );
}

/** What was turned down after a spell with no connection, each in the app's sentence, and one Got it for them all. */
function NotSentBox({ now, acts }: { now: Now; acts: StationActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const mark = useMarkSize(18);
  const stacked = useStacked();

  return (
    <Guarded changes={now.box.length}>
      <Card style={styles.box} testID="station.notSent">
        <View style={[styles.boxRow, stacked && styles.boxStacked]}>
          <AtFirstLine on={!stacked} words={15} line={1.35} mark={mark}>
            <Mark name="undo" size={mark} ink={tokens.colorInk} weight={2.2} />
          </AtFirstLine>
          <View style={[!stacked && styles.grow, styles.boxWords]}>
            <Wording size={15} line={1.35} weight="semibold" accessible heading>
              {t('service.notSent.heading')}
            </Wording>
            <View style={styles.boxLines}>
              {now.box.map((one, index) => (
                <BoxLine
                  key={`${one.dish}.${index}`}
                  lands={`box.${one.dish}`}
                  words={refusalLine(speech, now, one)}
                />
              ))}
            </View>
            <TintPress label={t('station.gotIt')} onPress={acts.gotIt} testID="station.gotIt" />
          </View>
        </View>
      </Card>
    </Guarded>
  );
}

function BoxLine({ lands, words }: { lands: string; words: string }) {
  const landing = useLanding(lands);

  return (
    <Words ref={landing} size={15} line={1.4} ink={INK2} figures accessible>
      {words}
    </Words>
  );
}

function Heading({ view }: { view: StationView }) {
  const { t } = useSpeech();
  const count = view.heading.length;

  return (
    <View style={styles.section}>
      <Part name="section.heading">
        <SectionHead
          section="heading"
          title={t('station.headingHere')}
          count={count === 0 ? null : `${count}`}
          said={t('station.trays', { count })}
        />
      </Part>
      {count === 0 ? (
        <Part name="empty.heading">
          <EmptyLine glyph="arrow" words={t('station.empty.noHeading')} />
        </Part>
      ) : (
        <Card style={styles.rows}>
          {view.heading.map((tray, index) => (
            <Part
              key={`${tray.id}|${tray.station ?? ''}`}
              name={`heading.${tray.id}|${tray.station ?? ''}`}
            >
              {index > 0 && <Hair inset={56} />}
              <OnItsWay tray={tray} />
            </Part>
          ))}
        </Card>
      )}
    </View>
  );
}

function OnItsWay({ tray }: { tray: StationTray }) {
  const speech = useSpeech();
  const { t } = speech;
  const big = useIPad();
  const started = t('station.print.started', { time: hourOf(tray.startedAt) });
  const needs = tray.needs.map((need) =>
    t('station.itemCount', { item: dishName(speech, need), count: need.count }),
  );
  const flagged = tray.flagged > 0 ? t('station.flagged', { count: tray.flagged }) : null;

  return (
    <HeardAsOne
      said={spoken([
        tray.station,
        tray.table,
        tray.waiter,
        started,
        ...needs.map((need) => need.replaceAll(' · ', ', ')),
        tray.paused && t('station.saidPaused'),
        flagged,
      ])}
      style={styles.onItsWay}
    >
      {tray.station != null && (
        <Words size={13} weight="bold" ink={tokens.colorAccentText}>
          {tray.station}
        </Words>
      )}
      <Wording size={big ? 22 : 20} line={1.3} weight="semibold">
        {t('station.headingRow', { table: tray.table, waiter: tray.waiter })}
      </Wording>
      <Words size={14} line={1.35} ink={INK2} figures>
        {started}
      </Words>
      <View style={styles.needs}>
        {needs.map((need) => (
          <Tag key={need} word={need} />
        ))}
        {tray.paused && <Chip word={t('station.paused')} glyph="pause" jewel="slate" tall={26} />}
        {flagged != null && <Chip word={flagged} glyph="flag" jewel="ruby" tall={26} />}
      </View>
    </HeardAsOne>
  );
}

function Opening() {
  const { t } = useSpeech();

  return (
    <View accessible accessibilityLabel={t('pending.loading')} testID="station.opening">
      <Card style={styles.outline}>
        <View style={styles.outlineHead}>
          <View style={[styles.bone, { width: '38%', height: 22 }]} />
          <View style={[styles.bone, { width: '62%', height: 13 }]} />
        </View>
        {[0, 1].map((row) => (
          <View key={row}>
            {row > 0 && <Hair />}
            <View style={styles.outlineRow}>
              <View style={[styles.bone, styles.boneDisc]} />
              <View style={[styles.grow, styles.outlineHead]}>
                <View style={[styles.bone, { width: '34%', height: 12 }]} />
                <View style={[styles.bone, { width: '58%', height: 18 }]} />
              </View>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const { t } = useSpeech();
  const press = usePress();
  useReadOut(t('station.failed'));

  return (
    <NoticeCard
      look="ruby"
      title={t('station.failed')}
      fix={{
        label: t('station.tryAgain'),
        onPress: () => press(onRetry),
        testID: 'station.retry',
      }}
      testID="station.failed"
    />
  );
}

function NotOpen({ floor, onBack }: { floor: boolean; onBack: () => void }) {
  const { t } = useSpeech();
  const press = usePress();

  return (
    <NoticeCard
      look="slate"
      title={t(floor ? 'station.refused.floorTitle' : 'station.refused.noneTitle')}
      line={t(floor ? 'station.refused.floorLine' : 'station.refused.noneLine')}
      fix={{
        label: t('station.refused.back'),
        onPress: () => press(onBack),
        testID: 'station.refused.back',
      }}
      testID="station.refused"
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BOARD.colorPage },
  grow: { flex: 1, minWidth: 0 },
  tools: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  column: { paddingTop: 4 },
  sections: { gap: 16 },
  section: { gap: 10 },
  cards: { gap: 12 },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  sideHead: { paddingTop: 4, paddingHorizontal: GUTTER.side, paddingBottom: 8 },
  columns: { flex: 1, flexDirection: 'row' },
  hereColumn: {
    paddingTop: 8,
    paddingLeft: GUTTER.side,
    paddingRight: COLUMNS / 2,
  },
  dishesRoom: {
    width: SIDE_DISHES + COLUMNS / 2 + GUTTER.side,
    flexGrow: 0,
    flexShrink: 0,
  },
  dishesColumn: { paddingTop: 8, paddingLeft: COLUMNS / 2, paddingRight: GUTTER.side },
  head: { gap: 16 },
  names: { gap: 4 },
  titleLine: { minHeight: 44, justifyContent: 'center' },
  freshRoom: { paddingTop: 4 },
  box: { paddingTop: 8, paddingBottom: 6 },
  boxRow: { flexDirection: 'row', gap: 10, paddingTop: 6, paddingBottom: 10 },
  boxStacked: { flexDirection: 'column' },
  boxWords: { gap: 8 },
  boxLines: { gap: 4 },
  rows: { paddingTop: 0, paddingBottom: 0 },
  onItsWay: { gap: 2, paddingVertical: 12 },
  needs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 6 },
  bone: { borderRadius: 8, backgroundColor: tokens.colorNeutralFill },
  boneTitle: { width: '48%', height: 28 },
  boneDisc: { width: 30, height: 30, borderRadius: 15 },
  outline: { paddingTop: 16, paddingBottom: 4 },
  outlineHead: { gap: 8, paddingBottom: 6 },
  outlineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  demo: { position: 'absolute', right: 20 },
});
