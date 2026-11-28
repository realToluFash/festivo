import { monthOfDay, needsLanding } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { StyleSheet, View } from 'react-native';

import { type Days, type Item, monthKey, rowTitle, rowWhen } from '../kit/calendar.ts';
import { tokens } from '../theme/tokens.ts';
import type { ShowParts } from './CalendarBoard.tsx';
import { DayRow, MilestoneLead, type RowProps, RowLine, YouTag, leadSide } from './CalendarDay.tsx';
import { Glyph } from './Glyph.tsx';

/** A row is overdue once its `at` has passed and its area still returns it; it stays on its own day. */
function overdue(item: Item, now: Date): boolean {
  return item.kind === 'milestone' && Date.parse(item.milestone.at) <= now.getTime();
}

/** Only what needs you: its rows, its empty lines and where Today lands. */
export function needsParts(t: TFunction, readerZone: string, now: Date): ShowParts {
  const when = (item: Item, locale: string) => {
    const time = rowWhen(item, locale, readerZone, now, t);

    return overdue(item, now) ? t('calendar.timeOverdue', { time }) : time;
  };

  function NeedsRow({ item, locale, big, onOpen }: RowProps) {
    const late = overdue(item, now);
    const args = {
      title: rowTitle(item),
      event: item.event.name,
      time: rowWhen(item, locale, readerZone, now, t),
    };

    return (
      <DayRow
        item={item}
        big={big}
        lead={<MilestoneLead item={item} side={leadSide(big)} />}
        tag={<YouTag />}
        label={t(late ? 'calendar.needsRowOverdue' : 'calendar.needsRow', args)}
        onOpen={onOpen}
      >
        <View style={styles.when}>
          {late && <Glyph name="clock" size={13} ink={tokens.colorBroken} weight={2.4} />}
          <RowLine words={when(item, locale)} figures late={late} />
        </View>
        <RowLine words={item.event.name} />
      </DayRow>
    );
  }

  return {
    Row: NeedsRow,
    lateOf: (item) => overdue(item, now),
    emptyDay: t('calendar.emptyNeedsDay'),
    emptyMonth: (month) => t('calendar.emptyNeedsMonth', { month }),
    everyMonth: true,
    landing: (days, from) => needsLanding(days, from, `month-${monthKey(monthOfDay(from))}`),
  };
}

const styles = StyleSheet.create({
  when: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
});
