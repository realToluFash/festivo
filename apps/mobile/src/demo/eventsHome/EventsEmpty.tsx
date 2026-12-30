import { type EventsFilters, filtered } from '@soirely/domain';
import type { ReactNode, Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { ClockPicture } from '../correctTimes/HoursPicture.tsx';
import { PillButton, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { CoverShapes } from '../overviewStages/StageCover.tsx';
import {
  AtFirstLine,
  Hairline,
  JewelDisc,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { type Tab, type Tile, PAST_PAGE } from './eventsHomeRules.ts';
import { footWords, noMatchWords, showMoreWords } from './eventsHomeWords.ts';
import { FilledPill, WhiteCard, WhitePill } from './EventsParts.tsx';

const ON = tokens.colorInkOnDark;
const BONE = '#E4E4EB';

function CentredTitle({ size, children }: { size: number; children: string }) {
  const line = size === 20 ? 1.25 : 1.3;
  if (useStacked())
    return (
      <WholeLine {...{ size, line }} weight="bold" centred heading style={styles.whole}>
        {children}
      </WholeLine>
    );

  return (
    <Words
      {...{ size, line }}
      weight="bold"
      tracking={-0.01}
      accessible
      accessibilityRole="header"
      style={styles.centredWords}
    >
      {children}
    </Words>
  );
}

function EmptyCard({
  title,
  line,
  wide,
  action,
  testID,
}: {
  title: string;
  line: string;
  wide: boolean;
  action?: ReactNode;
  testID: string;
}) {
  const big = useStacked();

  return (
    <WhiteCard style={styles.empty} testID={testID}>
      {!big && (wide ? <ClockPicture width={195} height={105} /> : <ClockPicture />)}
      <View style={styles.emptyTitle}>
        <CentredTitle size={20}>{title}</CentredTitle>
      </View>
      <Words
        size={15}
        line={1.45}
        ink={tokens.colorInkSecondary}
        accessible
        style={[styles.emptyLine, !big && styles.narrow]}
      >
        {line}
      </Words>
      {action != null && <View style={styles.emptyAction}>{action}</View>}
    </WhiteCard>
  );
}

const TAB_EMPTY = {
  upcoming: ['eventsScreen.emptyUpcomingTitle', 'eventsScreen.emptyUpcoming'],
  drafts: ['eventsScreen.emptyDraftsTitle', 'eventsScreen.emptyDrafts'],
  past: ['eventsScreen.emptyPastTitle', 'eventsScreen.emptyPast'],
} as const satisfies Record<Tab, readonly [string, string]>;

export function EmptyTab({
  tab,
  wide,
  speech: { t },
  action,
}: {
  tab: Tab;
  wide: boolean;
  speech: Speech;
  action?: ReactNode;
}) {
  const [title, line] = TAB_EMPTY[tab];

  return (
    <EmptyCard
      title={t(title)}
      line={t(line)}
      {...{ wide, action }}
      testID={`demo.eventsHome.empty.${tab}`}
    />
  );
}

const TILE_EMPTY = {
  invited: ['eventsScreen.tileNoneInvitedTitle', 'eventsScreen.tileNoneInvitedLine'],
  replied: ['eventsScreen.tileNoneRepliedTitle', 'eventsScreen.tileNoneRepliedLine'],
} as const satisfies Record<Tile, readonly [string, string]>;

export function EmptyTile({
  tile,
  wide,
  speech: { t },
}: {
  tile: Tile;
  wide: boolean;
  speech: Speech;
}) {
  const [title, line] = TILE_EMPTY[tile];

  return (
    <EmptyCard
      title={t(title)}
      line={t(line)}
      wide={wide}
      testID={`demo.eventsHome.emptyTile.${tile}`}
    />
  );
}

export function NothingMatches({
  query,
  filters,
  now,
  speech,
  onClearSearch,
  onClearFilters,
}: {
  query: string | null;
  filters: EventsFilters;
  now: Date;
  speech: Speech;
  onClearSearch: () => void;
  onClearFilters: () => void;
}) {
  const { t } = speech;
  const big = useStacked();
  const both = query != null && filtered(filters);

  return (
    <WhiteCard style={styles.none} testID="demo.eventsHome.noMatch">
      <View style={styles.noneMark}>
        <JewelDisc jewel="violet" glyph="search" size={56} glyphSize={24} />
      </View>
      <CentredTitle size={18}>{t('eventsSearch.noMatch')}</CentredTitle>
      <Words
        size={15}
        line={1.45}
        ink={tokens.colorInkSecondary}
        accessible
        style={[styles.centredWords, !big && styles.noneLine]}
      >
        {noMatchWords(query, filters, now, speech)}
      </Words>
      <View style={styles.noneActions}>
        {query != null && (
          <FilledPill
            label={t('eventsSearch.clearSearch')}
            onPress={onClearSearch}
            testID="demo.eventsHome.noMatch.search"
          />
        )}
        {both ? (
          <PillButton
            label={t('eventsSearch.clearFilters')}
            onPress={onClearFilters}
            testID="demo.eventsHome.noMatch.filters"
          />
        ) : (
          query == null && (
            <FilledPill
              label={t('eventsSearch.clearFilters')}
              onPress={onClearFilters}
              testID="demo.eventsHome.noMatch.filters"
            />
          )
        )}
      </View>
    </WhiteCard>
  );
}

const STEPS = [
  'eventsScreen.firstRunStepName',
  'eventsScreen.firstRunStepDefaults',
  'eventsScreen.firstRunStepOpen',
] as const;

/** Nothing yet, for somebody who may create an event. */
export function FirstCard({
  wide,
  speech: { t },
  createRef,
  onCreate,
}: {
  wide: boolean;
  speech: Speech;
  createRef: Ref<ViewInstance>;
  onCreate: () => void;
}) {
  const big = useStacked();
  const disc = useMarkSize(28);

  return (
    <View style={[styles.firstRoom, wide && styles.firstWide]}>
      <View
        style={[styles.first, wide ? styles.firstPad : styles.firstPhone]}
        testID="demo.eventsHome.first"
      >
        <CoverShapes look="day" />
        <Wording
          size={24}
          line={1.2}
          weight="bold"
          ink={ON}
          tracking={-0.01}
          accessible
          heading
          style={styles.firstTitle}
        >
          {t('eventsScreen.firstRunTitle')}
        </Wording>
        <View style={styles.steps}>
          {STEPS.map((step, index) => (
            <View
              key={step}
              style={[styles.step, big && styles.fromTop]}
              accessible
              accessibilityLabel={`${index + 1}. ${t(step)}`}
            >
              <AtFirstLine on={big} words={15.5} line={1.4} mark={disc}>
                <View
                  style={[styles.number, { width: disc, height: disc, borderRadius: disc / 2 }]}
                >
                  <Words size={14} line={1.1} weight="bold" ink={ON} maxFontSizeMultiplier={1.35}>
                    {String(index + 1)}
                  </Words>
                </View>
              </AtFirstLine>
              <Words size={15.5} line={1.4} weight="medium" ink={ON} style={styles.grow}>
                {t(step)}
              </Words>
            </View>
          ))}
        </View>
        <View style={styles.firstAction}>
          <WhitePill
            ref={createRef}
            label={t('eventsScreen.firstRunCreate')}
            glyph="plus"
            tall
            onPress={onCreate}
            testID="demo.eventsHome.first.create"
          />
        </View>
      </View>
    </View>
  );
}

/** Something that did not load, in ruby, with what to do about it. */
export function RubyNote({ words, testID }: { words: string; testID: string }) {
  const big = useStacked();
  const mark = useMarkSize(18);
  useReadOut(words, { interrupts: true });

  return (
    <View
      style={[styles.note, big && styles.noteStacked, jewelled('ruby', 10)]}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={words}
      testID={testID}
    >
      <Glyph name="alert" size={mark} ink={ON} weight={2.4} />
      <Wording
        size={15}
        line={1.4}
        weight="semibold"
        ink={ON}
        style={big ? styles.whole : styles.grow}
      >
        {words}
      </Wording>
    </View>
  );
}

export function ListFailed({ speech: { t }, onRetry }: { speech: Speech; onRetry: () => void }) {
  return (
    <>
      <RubyNote words={t('eventsScreen.failedLoad')} testID="demo.eventsHome.failed" />
      <View style={styles.start}>
        <PillButton
          label={t('eventsScreen.retry')}
          kind="primary"
          glyph="refresh"
          onPress={onRetry}
          testID="demo.eventsHome.failed.retry"
        />
      </View>
    </>
  );
}

const Bone = ({
  wide,
  tall,
  round,
}: {
  wide: number | `${number}%`;
  tall: number;
  round: number;
}) => <View style={[styles.bone, { width: wide, height: tall, borderRadius: round }]} />;

const LINES = [
  ['52%', '74%'],
  ['64%', '60%'],
  ['44%', '68%'],
  ['58%', '50%'],
] as const;

export function ListLoading({ speech: { t } }: { speech: Speech }) {
  const words = t('eventsScreen.loading');
  useReadOut(words);

  return (
    <View
      style={styles.bones}
      accessible
      accessibilityLabel={words}
      testID="demo.eventsHome.loading"
    >
      <Bone wide="100%" tall={48} round={14} />
      <Bone wide="100%" tall={48} round={16} />
      <Bone wide="100%" tall={200} round={22} />
      <WhiteCard style={styles.boneRows}>
        {LINES.map(([name, facts], index) => (
          <View key={name}>
            {index > 0 && <Hairline />}
            <View style={styles.boneRow}>
              <Bone wide={48} tall={48} round={14} />
              <View style={styles.boneWords}>
                <Bone wide={name} tall={14} round={7} />
                <Bone wide={facts} tall={11} round={6} />
              </View>
            </View>
          </View>
        ))}
      </WhiteCard>
    </View>
  );
}

const lastPage = (shown: number) => ((shown - 1) % PAST_PAGE) + 1;

/** The end of a tab: how many of its events are on the page, and in Past the way to the next ten. */
export function TabFoot({
  shown,
  total,
  more,
  busy,
  failed,
  speech,
  onMore,
}: {
  shown: number;
  total: number;
  /** How many the next press brings; 0 where all are here, or the tab has them all at once. */
  more: number;
  busy: boolean;
  failed: boolean;
  speech: Speech;
  onMore: () => void;
}) {
  const { t } = speech;
  const landed =
    shown > PAST_PAGE && !busy ? t('eventsScreen.moreShown', { count: lastPage(shown) }) : null;
  useReadOut(landed);

  return (
    <>
      {more > 0 && (
        <View style={styles.centre}>
          <PillButton
            label={busy ? t('eventsScreen.showingMore') : showMoreWords(more)}
            off={busy}
            onPress={onMore}
            testID="demo.eventsHome.more"
          />
        </View>
      )}
      {failed && (
        <RubyNote words={t('eventsScreen.moreFailed')} testID="demo.eventsHome.more.failed" />
      )}
      {landed != null && (
        <Words
          size={14}
          line={1.4}
          weight="medium"
          ink={tokens.colorInkSecondary}
          figures
          accessible
          style={styles.centredWords}
          testID="demo.eventsHome.more.landed"
        >
          {landed}
        </Words>
      )}
      <WholeLine
        size={13}
        line={1.4}
        weight="medium"
        ink={tokens.colorInkSecondary}
        figures
        centred
        style={styles.footer}
      >
        {footWords(shown, total, speech)}
      </WholeLine>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  whole: { alignSelf: 'stretch' },
  start: { flexDirection: 'row' },
  centre: { alignItems: 'center' },
  centredWords: { textAlign: 'center' },
  fromTop: { alignItems: 'flex-start' },
  empty: { alignItems: 'center', paddingTop: 22, paddingBottom: 26, paddingHorizontal: 16 },
  emptyTitle: { alignSelf: 'stretch', marginTop: tokens.spacePillEnd },
  emptyLine: { marginTop: tokens.spaceXs, textAlign: 'center' },
  narrow: { maxWidth: 300 },
  emptyAction: { marginTop: tokens.spaceXxl },
  none: {
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingVertical: 22,
    paddingHorizontal: tokens.spaceXxl,
  },
  noneMark: { marginBottom: tokens.spaceXs },
  noneLine: { maxWidth: 320 },
  noneActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: tokens.spaceMd,
    marginTop: tokens.spaceLg,
  },
  firstRoom: { width: '100%', borderRadius: BOARD.radiusCover, boxShadow: BOARD.coverShadow },
  firstWide: { maxWidth: 620 },
  first: {
    gap: tokens.spaceXs,
    borderRadius: BOARD.radiusCover,
    backgroundColor: tokens.colorAccent,
    backgroundImage: BOARD.coverFill,
    overflow: 'hidden',
  },
  firstPhone: { paddingVertical: tokens.spaceXxl, paddingHorizontal: 18 },
  firstPad: { paddingVertical: tokens.space3xl, paddingHorizontal: tokens.space4xl },
  firstTitle: { marginBottom: tokens.spaceXs },
  steps: { gap: tokens.spaceHair },
  step: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  number: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BOARD.colorCoverPill,
  },
  firstAction: { flexDirection: 'row', marginTop: tokens.spaceMd },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: 16,
  },
  noteStacked: { flexDirection: 'column' },
  bones: { gap: tokens.spacePillEnd },
  bone: { backgroundColor: BONE },
  boneRows: { paddingVertical: tokens.spaceHair, paddingHorizontal: tokens.spaceXl },
  boneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  boneWords: { flex: 1, minWidth: 0, gap: tokens.spaceSm },
  footer: { paddingTop: tokens.spaceHair, paddingBottom: tokens.spaceSm },
});
