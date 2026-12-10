import { monthOfDay, needsLanding } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { StyleSheet, View } from 'react-native';

import { monthKey, needsRowWords, overdue } from '../kit/calendar.ts';
import { tokens } from '../theme/tokens.ts';
import type { ShowParts } from './CalendarBoard.tsx';
import { DayRow, MilestoneLead, type RowProps, RowLine, YouTag, leadSide } from './CalendarDay.tsx';
import { Glyph } from './Glyph.tsx';

/** Only what needs you: its rows, its empty lines and where Today lands. */
export function needsParts(t: TFunction, readerZone: string, now: Date): ShowParts {
  function NeedsRow({ item, locale, big, onOpen }: RowProps) {
    const { when, late, label } = needsRowWords(item, locale, readerZone, now, t);

    return (
      <DayRow
        item={item}
        big={big}
        lead={<MilestoneLead item={item} side={leadSide(big)} />}
        tag={<YouTag />}
        label={label}
        onOpen={onOpen}
      >
        <View style={styles.when}>
          {late && <Glyph name="clock" size={13} ink={tokens.colorBroken} weight={2.4} />}
          <RowLine words={when} figures late={late} />
        </View>
        {item.kind !== 'consultation' && <RowLine words={item.event.name} />}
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
