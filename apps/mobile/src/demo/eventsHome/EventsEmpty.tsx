import { type EventsFilters, filtered } from '@soirely/domain';
import type { ReactNode } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { ClockPicture } from '../correctTimes/HoursPicture.tsx';
import { PillButton, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import {
  Hairline,
  JewelDisc,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { type Tab, type Tile, PAST_PAGE } from './eventsHomeRules.ts';
import { footWords, noMatchWords, story } from './eventsHomeWords.ts';
import { FilledPill, WhiteCard } from './EventsParts.tsx';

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

/** The first action of a card that says there is nothing, as it is laid out, or its whole message where it has none. */
type OnFirst = (event: LayoutChangeEvent) => void;

function EmptyCard({
  title,
  line,
  action,
  onFirst,
  testID,
}: {
  title: string;
  line: string;
  action?: ReactNode;
  onFirst: OnFirst;
  testID: string;
}) {
  const big = useStacked();

  return (
    <WhiteCard style={styles.empty} testID={testID}>
      {!big && <ClockPicture width={260} />}
      <View style={styles.emptyWords} onLayout={action == null ? onFirst : undefined}>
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
      </View>
      {action != null && (
        <View style={styles.emptyAction} onLayout={onFirst}>
          {action}
        </View>
      )}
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
  speech: { t },
  action,
  onFirst,
}: {
  tab: Tab;
  speech: Speech;
  action?: ReactNode;
  onFirst: OnFirst;
}) {
  const [title, line] = TAB_EMPTY[tab];

  return (
    <EmptyCard
      title={t(title)}
      line={t(line)}
      action={action}
      onFirst={onFirst}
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
  speech: { t },
  onFirst,
}: {
  tile: Tile;
  speech: Speech;
  onFirst: OnFirst;
}) {
  const [title, line] = TILE_EMPTY[tile];

  return (
    <EmptyCard
      title={t(title)}
      line={t(line)}
      onFirst={onFirst}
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
  onFirst,
}: {
  query: string | null;
  filters: EventsFilters;
  now: Date;
  speech: Speech;
  onClearSearch: () => void;
  onClearFilters: () => void;
  onFirst: OnFirst;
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
        <View style={styles.noneAction} onLayout={onFirst}>
          {query == null ? (
            <FilledPill
              label={t('eventsSearch.clearFilters')}
              onPress={onClearFilters}
              testID="demo.eventsHome.noMatch.filters"
            />
          ) : (
            <FilledPill
              label={t('eventsSearch.clearSearch')}
              onPress={onClearSearch}
              testID="demo.eventsHome.noMatch.search"
            />
          )}
        </View>
        {both && (
          <PillButton
            label={t('eventsSearch.clearFilters')}
            onPress={onClearFilters}
            testID="demo.eventsHome.noMatch.filters"
          />
        )}
      </View>
    </WhiteCard>
  );
}

/** Something that did not load, in ruby, with what to do about it. */
function RubyNote({ words, testID }: { words: string; testID: string }) {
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
      <Glyph name="warn" size={mark} ink={ON} weight={2.4} />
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
            label={
              busy ? t('eventsScreen.showingMore') : story('showMore', speech, { count: more })
            }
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
  emptyWords: { alignSelf: 'stretch', alignItems: 'center' },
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
  noneAction: { maxWidth: '100%' },
  noneActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: tokens.spaceMd,
    marginTop: tokens.spaceLg,
  },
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
