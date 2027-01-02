import {
  type FloorRead,
  type HowItsGoingRead,
  type QueueBoardRead,
  type QueueBoardSection,
  type ServiceRoom,
  floorTables,
} from '@soirely/domain';
import type { ReactNode, Ref, RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { Guarded, type HeldHandle, Holds, Part } from '../kitchenStation/HeldList.tsx';
import { KeptRoom } from '../kitchenStation/KeptRoom.tsx';
import { Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { ServiceTabBar } from '../serviceNext/NextFoot.tsx';
import { FreshLine, Opening, TopLine } from '../serviceNext/NextHead.tsx';
import { Beside, Card, INK2, Strip, useLanding } from '../serviceNext/NextKit.tsx';
import { type ListHandle, NextList } from '../serviceNext/NextList.tsx';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { tabFoot } from '../tabFoot.ts';
import { AlertsCard, useAlertsSaid } from './AlertsCard.tsx';
import {
  Cues,
  EarlierCard,
  KitchenCard,
  NowCard,
  SectionTitle,
  SectionsCard,
  ThresholdRows,
  ThresholdsCard,
} from './GoingCards.tsx';
import { type Now, type View as Shown, isOnline } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import type { Reading } from './leadStates.ts';
import { OnItCard, QueueCard, QueueList, lineOfSection } from './QueueCards.tsx';
import { ResultNotice } from './ResultNotice.tsx';
import { ListCard, PlanCard, SectionCards } from './RoomCards.tsx';
import { ServiceCard, ThresholdsPress } from './ServiceCard.tsx';
import { TableBeside } from './TablePanel.tsx';

const GUTTER = { phone: 20, landscape: 28, portrait: 32 } as const;
const HEAD = 300;
const RAIL = 320;
const BAR_TOP = 8;
const LIST_END = 24;
const ABOVE_TABS = 12;

const LEADS = [
  'service.next.title',
  'service.floor.title',
  'service.run.title',
  'service.room.alerts.team',
] as const;

export const serviceTabs = (manage: boolean, acts: LeadActs) => ({
  tabs: manage ? LEADS : LEADS.slice(0, 3),
  here: 'service.run.title',
  onTab: acts.tab,
});

export interface Reads {
  room: ServiceRoom;
  going: HowItsGoingRead;
  floor: FloorRead;
  board: QueueBoardRead;
  event: string;
  manage: boolean;
}

export interface PageProps {
  now: Now;
  reads: Reads;
  reading: Reading;
  view: Shown;
  /** The section an iPad shows beside the others, and a phone in a sheet. */
  section: QueueBoardSection | null;
  acts: LeadActs;
  /** Goes up with each change of the service's steps. */
  steps: number;
  /** Goes up as something over the page closes, whose place on the page then takes no press. */
  asks: number;
  control: ReactNode;
  list: RefObject<ListHandle | null>;
  parts: Ref<HeldHandle>;
  startAt: string | null;
}

/** What a change leaves in its place: a step's own card under the title until the next one is asked, and otherwise the chosen section. */
function workedOn({ keeps, result }: Now, section: QueueBoardSection | null): string | null {
  if (keeps != null || result != null) return 'head';

  return section == null ? null : `section.${section.id}`;
}

export function LeadPage(props: PageProps) {
  const { now, reads, reading, view, section, acts, asks, control, list, parts, startAt } = props;
  const { t } = useSpeech();
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const phone = layout === 'phone';
  const side = layout === 'landscape';
  const read = reading === 'read';
  const running = reads.room.phase === 'on';
  const requests = reads.floor.requests ?? [];
  useAlertsSaid({
    alerts: reads.going.alerts,
    requests,
    now,
    on: read && reads.manage && running,
  });
  const table = now.open?.kind === 'table' ? now.open.table : null;
  const opened =
    side && table != null ? floorTables(reads.floor).find(({ key }) => key === table) : null;
  const gutter = GUTTER[layout];
  const padFoot = Math.max(insets.bottom - BAR_TOP, ABOVE_TABS);
  const tabs = phone ? tabFoot(insets.bottom) + PHONE_TAB_BAR : BAR_TOP + PHONE_TAB_BAR + padFoot;

  const bar = serviceTabs(reads.manage, acts);

  const head = <Head {...{ now, reads, reading, layout }} />;
  const rail = reads.manage && running && (
    <Block name="alerts">
      <AlertsCard
        alerts={reads.going.alerts}
        requests={requests}
        now={now}
        form={phone ? 'phone' : side ? 'rail' : 'across'}
        acts={acts}
      />
    </Block>
  );
  const column = <SectionColumn {...{ reads, section, now, acts }} />;
  const body = phone ? (
    <PhoneBody {...props} rail={rail} />
  ) : (
    <>
      <Block name="switch">
        <ViewSwitch view={view} manage={reads.manage} onView={acts.view} />
      </Block>
      {view === 'going' ? (
        <GoingOnPad {...props} column={column} />
      ) : (
        <RoomOnPad {...props} table={table} />
      )}
    </>
  );

  return (
    <Guarded changes={asks} style={[styles.whole, side && styles.row]}>
      <View style={styles.page}>
        <View style={{ height: insets.top }} />
        <TopLine
          back={t(reads.manage ? 'eventNav.overview' : 'myNight.title')}
          onBack={acts.back}
          control={control}
          testID="lead.back"
        />
        <NextList
          ref={list}
          foot={tabs + LIST_END}
          style={styles.whole}
          content={[styles.content, { paddingTop: side ? 4 : 8, paddingHorizontal: gutter }]}
          testID="lead.page"
        >
          <Holds
            ref={parts}
            worked={phone || view !== 'going' ? null : workedOn(now, section)}
            startAt={startAt}
            style={styles.column}
          >
            {side ? (
              <View style={styles.pair}>
                <Part name="head" style={styles.head}>
                  {head}
                </Part>
                <View style={styles.beside}>{read && <Running {...props} />}</View>
              </View>
            ) : (
              <>
                <Part name="head">{head}</Part>
                {read && <Running {...props} />}
              </>
            )}
            {reading === 'opening' && <Opening />}
            {reading === 'failed' && <RoomFailed onRetry={acts.retry} />}
            {read && !phone && !side && rail}
            {read &&
              (side && rail !== false && opened == null ? (
                <View style={styles.pair}>
                  <View style={[styles.beside, styles.column]}>{body}</View>
                  <View style={styles.rail}>{rail}</View>
                </View>
              ) : (
                body
              ))}
          </Holds>
        </NextList>
        {phone && (
          <ServiceTabBar
            {...bar}
            phone
            style={[styles.tabsPhone, { bottom: tabFoot(insets.bottom) }]}
          />
        )}
      </View>
      {opened != null && (
        <View style={{ marginBottom: tabs }}>
          <TableBeside floor={reads.floor} table={opened} top={insets.top} acts={acts} />
        </View>
      )}
      {!phone && (
        <View style={[styles.bar, { height: tabs }]}>
          <ServiceTabBar {...bar} phone={false} style={styles.tabsPad} />
        </View>
      )}
    </Guarded>
  );
}

/** A part of the page. When a change over it moves it, it takes no press for a moment. */
function Block({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Part name={name}>
      <Guarded name={name} changes={0}>
        {children}
      </Guarded>
    </Part>
  );
}

function Head({
  now,
  reads,
  reading,
  layout,
}: Pick<PageProps, 'now' | 'reads' | 'reading'> & { layout: ReturnType<typeof useShellLayout> }) {
  const { t } = useSpeech();
  const title = useLanding('title');
  const upright = layout === 'portrait';
  const online = isOnline(now);

  return (
    <View style={styles.names}>
      <View style={styles.titleLine}>
        <Wording
          ref={title}
          size={upright ? 34 : 28}
          line={1.1}
          weight="bold"
          tracking={-0.02}
          accessible
          heading
        >
          {t('service.run.title')}
        </Wording>
      </View>
      <Words size={upright ? 17 : 15} line={1.3} ink={INK2} accessible>
        {reads.event}
      </Words>
      {reading === 'read' && (
        <KeptRoom style={styles.fresh}>
          {reads.room.phase === 'notStarted' && online ? (
            <NotStarted />
          ) : (
            <FreshLine
              now={{ at: now.at, offlineSince: now.offlineSince, kept: [] }}
              testID="lead"
            />
          )}
        </KeptRoom>
      )}
    </View>
  );
}

function NotStarted() {
  const { t } = useSpeech();
  const mark = useMarkSize(14);

  return (
    <View style={styles.notStarted} accessible testID="lead.fresh">
      <Beside words={14} line={1.4} mark={mark}>
        <Mark name="hourglass" size={mark} ink={INK2} weight={2.2} />
      </Beside>
      <Words size={14} line={1.4} weight="semibold" style={styles.shrink}>
        {t('service.fresh.notStarted')}
      </Words>
    </View>
  );
}

function RoomFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useSpeech();
  useReadOut(t('service.run.failed'));

  return (
    <NoticeCard
      look="ruby"
      title={t('service.run.failed')}
      fix={{ label: t('service.run.tryAgain'), onPress: onRetry, testID: 'lead.retry' }}
      beside
      testID="lead.failed"
    />
  );
}

/** The card that runs the service, and what follows from it: what the last step came to, and what is suggested next. */
function Running({ now, reads, acts, steps }: PageProps) {
  const phone = useShellLayout() === 'phone';
  const { room, going, manage } = reads;
  const held = room.suggestion?.heldUntil ?? null;
  const thresholds = manage && room.phase === 'on' && !phone;

  return (
    <View style={styles.column}>
      <Block name="service">
        <ServiceCard
          {...{ now, room, going, manage, acts }}
          short={phone}
          changes={steps}
          beside={
            thresholds ? <ThresholdsPress open={now.thresholds} onPress={acts.thresholds} /> : null
          }
        />
      </Block>
      {thresholds && now.thresholds && (
        <Block name="thresholds">
          <Card style={styles.thresholds} testID="lead.thresholds.card">
            <ThresholdRows {...{ room, now, acts }} />
          </Card>
        </Block>
      )}
      {now.result != null && now.result.kind !== 'found' && (
        <Part name="result">
          <ResultNotice result={now.result} room={room} />
        </Part>
      )}
      {(room.prompt != null || room.suggestion != null) && (
        <Block name="cues">
          <View style={styles.column}>
            <Cues
              room={held == null ? room : { ...room, suggestion: null }}
              held={
                held == null || room.suggestion == null
                  ? null
                  : { course: room.suggestion.course.name, until: held }
              }
              {...{ now, acts }}
            />
          </View>
        </Block>
      )}
    </View>
  );
}

function GoingFailed() {
  const { t } = useSpeech();
  useReadOut(t('service.going.loadFailed'));

  return (
    <Strip
      look="ruby"
      glyph="failed"
      words={t('service.going.loadFailed')}
      testID="lead.going.failed"
    />
  );
}

function Sections({ now, reads, section, acts, chosen }: PageProps & { chosen: boolean }) {
  const { t } = useSpeech();
  const failed = now.failed === 'pause';
  useReadOut(failed ? t('service.going.failed') : null);

  return (
    <>
      <Block name="sections">
        <SectionsCard
          going={reads.going}
          chosen={chosen ? (section?.id ?? null) : null}
          now={now}
          acts={acts}
        />
      </Block>
      {failed && (
        <Part name="pause.failed">
          <Strip
            look="ruby"
            glyph="info"
            words={t('service.going.failed')}
            testID="lead.pause.failed"
          />
        </Part>
      )}
    </>
  );
}

function PhoneBody(props: PageProps & { rail: ReactNode }) {
  const { now, reads, section, acts, rail } = props;
  const { going, room, board, manage } = reads;
  if (room.phase !== 'on')
    return (
      <Block name="queues">
        <QueueList board={board} chosen={null} acts={acts} />
      </Block>
    );

  return (
    <>
      {rail}
      {now.fails === 'going' ? (
        <GoingFailed />
      ) : (
        <>
          {going.course != null && going.counts != null && (
            <Block name="now">
              <NowCard course={going.course.name} counts={going.counts} />
            </Block>
          )}
          <Sections {...props} section={section} chosen={false} />
          <Block name="kitchen">
            <KitchenCard items={going.kitchen} acts={acts} />
          </Block>
          {going.earlier.length > 0 && (
            <Block name="earlier">
              <EarlierCard earlier={going.earlier} />
            </Block>
          )}
        </>
      )}
      {manage && room.phase === 'on' && (
        <Block name="thresholds">
          <ThresholdsCard {...{ room, now, acts }} />
        </Block>
      )}
    </>
  );
}

function GoingOnPad(props: PageProps & { column: ReactNode }) {
  const { now, reads, section, acts, column } = props;
  const { going, board, room } = reads;
  const upright = useShellLayout() === 'portrait';
  const quiet = room.phase !== 'on';
  if (now.fails === 'going') return <GoingFailed />;

  return (
    <>
      {!quiet && going.course != null && going.counts != null && (
        <Block name="now">
          <NowCard course={going.course.name} counts={going.counts} />
        </Block>
      )}
      <View style={quiet && upright ? styles.column : styles.pair}>
        <View style={[!(quiet && upright) && styles.beside, styles.column]}>
          {quiet ? (
            <Block name="queues">
              <QueueList board={board} chosen={section?.id ?? null} acts={acts} />
            </Block>
          ) : (
            <Sections {...props} chosen />
          )}
          {going.earlier.length > 0 && (
            <Block name="earlier">
              <EarlierCard earlier={going.earlier} />
            </Block>
          )}
        </View>
        <View style={!(quiet && upright) && styles.beside}>{column}</View>
      </View>
      {!quiet && (
        <Block name="kitchen">
          <KitchenCard items={going.kitchen} acts={acts} />
        </Block>
      )}
    </>
  );
}

function RoomOnPad({
  now,
  reads: { floor },
  view,
  table,
  acts,
}: PageProps & { table: string | null }) {
  return (
    <>
      <Block name="room.sections">
        <SectionCards floor={floor} />
      </Block>
      <Block name="room">
        {view === 'list' ? (
          <ListCard {...{ floor, acts }} open={table} sort={now.sort} />
        ) : (
          <PlanCard {...{ floor, acts }} open={table} />
        )}
      </Block>
    </>
  );
}

/** The chosen section's people and its queue: a column of its own on an iPad, a sheet on a phone. */
function SectionColumn({
  reads,
  section,
  now,
  acts,
}: Pick<PageProps, 'reads' | 'section' | 'now' | 'acts'>) {
  const speech = useSpeech();
  if (section == null) return null;

  return (
    <Block name="column">
      <View style={styles.column}>
        <SectionTitle name={section.name} line={lineOfSection(speech, section)} />
        <OnItCard board={reads.board} section={section} />
        <QueueCard {...{ section, now, acts }} roomy />
      </View>
    </Block>
  );
}

const VIEWS: readonly Shown[] = ['going', 'plan', 'list'];

/** How it's going, Plan or List: an iPad shows one of them under the service's card. */
function ViewSwitch({
  view,
  manage,
  onView,
}: {
  view: Shown;
  manage: boolean;
  onView: (view: Shown) => void;
}) {
  const { t } = useSpeech();
  const press = usePress();

  return (
    <View style={styles.switch} accessibilityRole="tablist" testID="lead.views">
      {VIEWS.filter((one) => manage || one !== 'going').map((one) => {
        const on = one === view;
        const word = t(`service.room.view.${one}`);

        return (
          <Pressable
            key={one}
            onPress={() => press(() => onView(one))}
            style={({ pressed }) => [
              styles.tab,
              on && styles.tabOn,
              pressed && !on && styles.pressed,
            ]}
            accessibilityRole="tab"
            accessibilityLabel={word}
            accessibilityState={{ selected: on }}
            testID={`lead.view.${one}`}
          >
            <Words size={14} line={1.2} weight="semibold" ink={on ? tokens.colorInk : INK2}>
              {word}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
  row: { flexDirection: 'row' },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  content: { flexGrow: 1 },
  column: { gap: 16 },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  head: { width: HEAD, flexShrink: 0 },
  beside: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  rail: { width: RAIL, flexShrink: 0 },
  names: { gap: 4 },
  titleLine: { minHeight: 44, justifyContent: 'center' },
  fresh: { paddingTop: 4 },
  notStarted: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20 },
  shrink: { flexShrink: 1, minWidth: 0 },
  thresholds: { paddingTop: 4, paddingBottom: 4 },
  switch: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    padding: 4,
    borderRadius: 26,
    backgroundColor: BOARD.colorPage,
  },
  tab: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  tabOn: { backgroundColor: tokens.colorCard, boxShadow: '0 1px 2px rgba(20,22,28,0.04)' },
  pressed: { opacity: 0.6 },
  tabsPhone: { position: 'absolute', left: 18, right: 18 },
  tabsPad: { width: 520, maxWidth: '92%' },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingTop: BAR_TOP,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
    backgroundColor: BOARD.colorPage,
  },
});
