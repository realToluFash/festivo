import type { FloorRead, NextView } from '@soirely/domain';
import type { ReactNode, Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';

import { useReadOut } from '../../components/ReadOut.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { AtFirstLine, Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { INK2, Strip, useLanding } from './NextKit.tsx';
import type { NextActs } from './nextActs.ts';
import { gets } from './nextGets.ts';
import { type Now, keptOnRunOut } from './nextNow.ts';
import { hourOf, seatOf, spoken, storyWords } from './nextWords.ts';
import { usePress } from './PressZone.tsx';

/** The words of the page's own bar grow this many times at most, so that it leaves the page its room. */
export const BAR_MOST = 1.35;

const tableName = (floor: FloorRead, key: string) =>
  floor.courses[0]?.tables.find((one) => one.key === key)?.name ?? '';

/** The way back, and beside it the demo's own control. */
export function TopLine({
  back,
  onBack,
  control,
  gutter,
  testID = 'next.back',
}: {
  back: string;
  onBack: () => void;
  control: ReactNode;
  /** How far in from the page's sides it stands. */
  gutter?: number;
  testID?: string;
}) {
  const upright = useShellLayout() === 'portrait';
  const press = usePress();

  return (
    <View style={[styles.top, { paddingHorizontal: gutter ?? (upright ? 24 : 20) }]}>
      <Pressable
        onPress={() => press(onBack)}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={back}
        testID={testID}
      >
        <Mark name="back" size={20} ink={tokens.colorInk} weight={2.4} />
        <Words size={15} weight="semibold" maxFontSizeMultiplier={BAR_MOST} style={styles.shrink}>
          {back}
        </Words>
      </Pressable>
      {control}
    </View>
  );
}

/** Whether the floor is as it is on the server, and how much of the waiter's waits on this device. */
export function FreshLine({
  now,
  notStarted = false,
  testID = 'next',
}: {
  now: Pick<Now, 'at' | 'offlineSince'> & { kept: readonly unknown[] };
  /** No course has been fired, so there is nothing to be up to date with. */
  notStarted?: boolean;
  testID?: string;
}) {
  const { t } = useSpeech();
  const dot = useMarkSize(8);
  const glass = useMarkSize(16);
  const words =
    now.offlineSince == null
      ? t(notStarted ? 'service.fresh.notStarted' : 'service.fresh.connected', {
          time: hourOf(now.at),
        })
      : now.kept.length === 0
        ? t('service.fresh.noConnection', { time: hourOf(now.offlineSince) })
        : t('service.fresh.noConnectionWaiting', {
            time: hourOf(now.offlineSince),
            count: now.kept.length,
          });
  useReadOut(now.offlineSince == null ? null : words, { quietAtMount: true });
  if (now.offlineSince != null)
    return <Strip look="topaz" glyph="wifiOff" words={words} testID={`${testID}.offline`} />;

  return (
    <View style={styles.fresh} accessible accessibilityLabel={words} testID={`${testID}.fresh`}>
      <AtFirstLine on words={14} line={1.4} mark={notStarted ? glass : dot}>
        {notStarted ? (
          <Mark name="hourglass" size={glass} ink={INK2} weight={2.2} />
        ) : (
          <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2 }]} />
        )}
      </AtFirstLine>
      <Words
        size={14}
        line={1.4}
        {...(notStarted ? { weight: 'semibold' } : { ink: INK2 })}
        figures
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

export function PageHead({
  event = null,
  title,
  line,
  now,
  upright,
  fresh = true,
  end,
  titleRef,
}: {
  event?: string | null;
  title: string;
  line: string | null;
  now: Now;
  upright: boolean;
  fresh?: boolean;
  end?: ReactNode;
  titleRef: Ref<TextHandle>;
}) {
  return (
    <View style={styles.head}>
      {event != null && (
        <Words size={13} weight="semibold" ink={INK2} accessible>
          {event}
        </Words>
      )}
      <View style={styles.titleLine}>
        <View style={styles.grow}>
          <Wording
            ref={titleRef}
            size={upright ? 34 : 28}
            line={1.1}
            weight="bold"
            tracking={-0.02}
            accessible
            heading
          >
            {title}
          </Wording>
        </View>
        {end}
      </View>
      {line != null && (
        <Words size={upright ? 17 : 15} ink={INK2} accessible>
          {line}
        </Words>
      )}
      {fresh && (
        <View style={styles.freshRoom}>
          <FreshLine now={now} />
        </View>
      )}
    </View>
  );
}

/** What the guest is getting where the floor lead chose before the waiter's last answer. */
export function ToldNotice({ now, floor }: { now: Now; floor: FloorRead }) {
  const speech = useSpeech();
  const landing = useLanding('told');
  const { told } = now;
  if (told == null) return null;
  const table = tableName(floor, told.table);

  return (
    <NoticeCard
      look="ruby"
      title={speech.t('service.next.requestSeat', { table, seat: told.seat })}
      aloud={storyWords(speech).seatSaid(table, String(told.seat))}
      line={gets(speech, told)}
      place={landing}
      testID="next.told"
    />
  );
}

/** What has changed on the floor since the waiter last looked, over everything to do. */
export function HeadNotices({
  now,
  view,
  floor,
  lost,
  moved,
  acts,
}: {
  now: Now;
  view: NextView;
  floor: FloorRead;
  lost: string | null;
  moved: string | null;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const waiting = keptOnRunOut(now);

  return (
    <>
      {moved != null && (
        <MovedStrip
          words={t('service.queue.told', {
            name: floor.floorLead ?? '',
            table: tableName(floor, moved),
          })}
          onClose={acts.closeMoved}
        />
      )}
      {lost != null && (
        <NoticeCard
          look="sapphire"
          title={t('service.notSent.trayNotYours', { name: lost })}
          line={t('service.next.afterTrayRefusal')}
          alike
          testID="next.lost"
        />
      )}
      {view.landed.map((one) => (
        <NoticeCard
          key={`${one.plateId}.${one.item}`}
          look="emerald"
          title={
            one.with == null
              ? t('service.runOut.landedWithout', { seat: seatOf(speech, one), item: one.item })
              : t('service.runOut.landed', {
                  seat: seatOf(speech, one),
                  substitute: one.with,
                  item: one.item,
                })
          }
          testID={`next.landed.${one.plateId}`}
        />
      ))}
      {view.available.map((one) => (
        <NoticeCard
          key={one.key}
          look="emerald"
          title={t('service.ask.available', { item: one.name ?? '' })}
          testID={`next.available.${one.key}`}
        />
      ))}
      {waiting > 0 && (
        <Strip
          look="ruby"
          glyph="wifiOff"
          words={t('service.next.stepsWaiting', { count: waiting })}
          testID="next.stepsWaiting"
        />
      )}
    </>
  );
}

function MovedStrip({ words, onClose }: { words: string; onClose: () => void }) {
  const { t } = useSpeech();
  useReadOut(words);

  return (
    <View style={styles.moved} testID="next.moved">
      <Words
        size={15}
        line={1.35}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        accessible
        style={[styles.grow, styles.movedWords]}
      >
        {words}
      </Words>
      <Pressable
        onPress={onClose}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('toast.close')}
        testID="next.moved.close"
      >
        <Mark name="x" size={16} ink={tokens.colorInkOnDark} weight={2.4} />
      </Pressable>
    </View>
  );
}

const [GOLD, LILAC, ROSE, BLUE] = ['#E3A72F', '#8B6CD6', '#D96C8A', BOARD.colorGuests] as const;
const HALVES = [
  [13, GOLD, 50, 30, -18],
  [8, ROSE, 184, 14, 200],
  [9, BLUE, 228, 90, -70],
  [11, LILAC, 64, 114, 150],
] as const;
const STRIPS = [
  [28, LILAC, 88, 12, 24],
  [26, GOLD, 216, 42, -40],
  [22, ROSE, 38, 80, 62],
  [18, BLUE, 198, 118, -12],
] as const;

/** Everybody at the waiter's tables has what they can have. */
export function NothingToServe() {
  const { t } = useSpeech();

  return (
    <View style={styles.nothing} testID="next.nothing">
      <View
        style={styles.picture}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width={260} height={132} viewBox="0 0 260 132">
          {HALVES.map(([r, fill, x, y, turn]) => (
            <Path
              key={x}
              d={`M${-r} ${r / 2}A${r} ${r} 0 0 1 ${r} ${r / 2}Z`}
              fill={fill}
              transform={`translate(${x} ${y}) rotate(${turn})`}
            />
          ))}
          {STRIPS.map(([wide, fill, x, y, turn]) => (
            <G key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
              <Rect x={-wide / 2} y={-4} width={wide} height={8} rx={4} fill={fill} />
            </G>
          ))}
        </Svg>
        <View style={styles.disc}>
          <Mark name="tick" size={36} ink={tokens.colorInkOnDark} weight={2} />
        </View>
      </View>
      <Wording size={20} line={1.25} weight="bold" centred accessible style={styles.nothingWords}>
        {t('service.next.nothing')}
      </Wording>
    </View>
  );
}

const OUTLINE = [
  ['38%', 14],
  ['64%', 22],
  ['100%', 44],
] as const;

export function Opening() {
  const { t } = useSpeech();

  return (
    <View accessible accessibilityLabel={t('pending.loading')} testID="next.opening">
      <View style={styles.lines}>
        <View style={[styles.bone, { width: '56%', height: 14 }]} />
        <View style={[styles.bone, { width: '48%', height: 12 }]} />
      </View>
      <View style={styles.boneCard}>
        {OUTLINE.map(([width, height]) => (
          <View key={height} style={[styles.bone, { width, height }]} />
        ))}
      </View>
    </View>
  );
}

export function DidNotLoad({ onRetry }: { onRetry: () => void }) {
  const { t } = useSpeech();
  useReadOut(t('service.floor.loadFailed'));

  return (
    <NoticeCard
      look="ruby"
      title={t('service.floor.loadFailed')}
      fix={{ label: t('service.floor.tryAgain'), onPress: onRetry, testID: 'next.retry' }}
      beside
      testID="next.failed"
    />
  );
}

export function NoAccess() {
  const { t } = useSpeech();

  return (
    <View
      style={styles.noAccess}
      accessible
      accessibilityLabel={spoken([
        t('service.floor.refused.title'),
        t('service.floor.refused.line'),
      ])}
      testID="next.noAccess"
    >
      <View style={styles.lock}>
        <Mark name="lock" size={28} ink={tokens.colorAccent} weight={2} />
      </View>
      <Words size={17} style={styles.centred}>
        {t('service.floor.refused.title')}
      </Words>
      <Words size={15} line={1.45} ink={INK2} style={styles.centred}>
        {t('service.floor.refused.line')}
      </Words>
    </View>
  );
}

export function NoSection({ lead }: { lead: string | null }) {
  const { t } = useSpeech();

  return (
    <NoticeCard
      look="sapphire"
      title={
        lead == null ? t('service.floor.noSectionNoLead') : t('service.floor.noSection', { lead })
      }
      testID="next.noSection"
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  centred: { textAlign: 'center' },
  top: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  back: {
    minHeight: 44,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  head: { gap: 4 },
  titleLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  freshRoom: { paddingTop: 4 },
  fresh: { minHeight: 20, flexDirection: 'row', gap: 8 },
  dot: { backgroundColor: BOARD.colorDone },
  moved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 2,
    paddingVertical: 1,
    borderRadius: 14,
    backgroundColor: tokens.colorDark,
    boxShadow: BOARD.shadowToast,
  },
  movedWords: { paddingVertical: 10 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  nothing: { alignItems: 'center', paddingTop: 20, paddingBottom: 24 },
  picture: { width: 260, height: 132 },
  disc: {
    position: 'absolute',
    left: 88,
    top: 26,
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 42,
    backgroundColor: tokens.colorAccent,
    backgroundImage: [
      'radial-gradient(ellipse 60% 60% at 0% 96%, rgba(59,125,216,0.8) 0%, rgba(59,125,216,0) 100%)',
      'radial-gradient(ellipse 64% 64% at 100% 100%, rgba(227,167,47,0.85) 0%, rgba(227,167,47,0) 100%)',
      'radial-gradient(ellipse 62% 62% at 100% 8%, rgba(217,108,138,0.9) 0%, rgba(217,108,138,0) 100%)',
      'radial-gradient(ellipse 70% 70% at 0% 0%, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 100%)',
    ].join(', '),
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.25), 0 6px 12px -5px rgba(90,61,240,0.3)',
  },
  nothingWords: { marginTop: 14, maxWidth: 240 },
  lines: { gap: 10, paddingTop: 2, paddingBottom: 14 },
  bone: { borderRadius: 8, backgroundColor: tokens.colorNeutralFill },
  boneCard: {
    gap: 12,
    padding: 16,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  noAccess: { alignItems: 'center', gap: 16, paddingVertical: 8 },
  lock: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: tokens.colorAccentTint,
  },
  pressed: { opacity: 0.6 },
});
