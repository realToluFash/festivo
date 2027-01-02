import { eventDayOf, eventDaysBetween, wallDay, wallOfZoned } from '@soirely/domain';
import { StyleSheet, View } from 'react-native';

import { clockOf } from '../../kit/checkIn.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { type Door, shownList } from './scanCodeFlow.ts';
import { WEDDING } from './scanCodeSample.ts';

type T = ReturnType<typeof useSpeech>['t'];

export function countWords(t: T, door: Door): string | null {
  const count = shownList(door)?.count;

  return count == null
    ? null
    : t('checkIn.count', { count: count.attended, expected: count.expected });
}

export function offlineWords(t: T, door: Door): string | null {
  if (door.offlineSince == null) return null;
  const time = clockOf(door.offlineSince);

  return door.waiting.length === 0
    ? t('checkIn.scan.offlineSince', { time })
    : t('checkIn.scan.offlineWaiting', { count: door.waiting.length, time });
}

export const erasedWords = (t: T, count: number) => ({
  title: t('checkIn.refused', { count }),
  line: t('checkIn.refusedWhy', { count }),
});

export function OfflineNotice({ door }: { door: Door }) {
  const { t } = useSpeech();
  const words = offlineWords(t, door);

  return words == null ? null : <NoticeCard look="topaz" title={words} testID="scan.offline" />;
}

export function ErasedNotice({
  count,
  beside,
  onGotIt,
}: {
  count: number;
  beside: boolean;
  onGotIt: () => void;
}) {
  const { t } = useSpeech();

  return (
    <NoticeCard
      look="topaz"
      {...erasedWords(t, count)}
      beside={beside}
      fix={{ label: t('checkIn.gotIt'), onPress: onGotIt, testID: 'scan.erased.gotIt' }}
      testID="scan.erased"
    />
  );
}

function dayNow(now: string) {
  const days = eventDaysBetween(
    wallDay(WEDDING.startsAt, WEDDING.timeZone),
    wallDay(WEDDING.endsAt, WEDDING.timeZone),
  );

  return { day: days.indexOf(eventDayOf(wallOfZoned(now))) + 1, total: days.length };
}

/** The door's count beside the camera, on an iPad on its side. */
export function DoorCard({ door }: { door: Door }) {
  const { t } = useSpeech();
  const dot = useMarkSize(9);
  const list = shownList(door);
  if (list == null) return null;
  const { attended, expected } = list.count;

  return (
    <View style={styles.card}>
      <HeardAsOne said={nowSaid(t, door)} style={styles.now}>
        <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2 }]} />
        <Words size={13} weight="semibold">
          {t('eventsScreen.happeningNow')}
        </Words>
        <Words size={13} ink={tokens.colorInkSecondary} figures>
          {`· ${t('todayScreen.dayOfCapital', dayNow(door.now))}`}
        </Words>
      </HeardAsOne>
      <HeardAsOne said={countWords(t, door) ?? ''} style={styles.count} testID="scan.count">
        <Words size={28} line={1.15} weight="bold" tracking={-0.01} figures>
          {t('checkIn.countFigure', { count: attended, expected })}
        </Words>
        <Words size={15} weight="medium" ink={tokens.colorInkSecondary}>
          {t('checkIn.countWord', { count: attended })}
        </Words>
      </HeardAsOne>
      <View style={styles.track}>
        <View style={[styles.share, { width: `${(100 * attended) / expected}%` }]} />
      </View>
      <Wording size={14} line={1.45} ink={tokens.colorInkSecondary} figures accessible>
        {t('checkIn.openedAt', { time: clockOf(list.opensAt) })}
      </Wording>
    </View>
  );
}

const nowSaid = (t: T, door: Door) =>
  `${t('eventsScreen.happeningNow')}, ${t('todayScreen.dayOfCapital', dayNow(door.now))}`;

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  now: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7 },
  dot: { backgroundColor: tokens.colorInk, boxShadow: '0 0 0 3px rgba(13,13,18,0.22)' },
  count: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: 7,
    marginTop: -2,
  },
  track: { height: 6, overflow: 'hidden', borderRadius: 3, backgroundColor: LOOK.hair },
  share: { height: 6, borderRadius: 3, backgroundColor: tokens.colorAccent },
});
