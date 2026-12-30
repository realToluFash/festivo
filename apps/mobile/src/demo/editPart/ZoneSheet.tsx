import { type Wall, zonesAtStart } from '../events/startOffsets.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { pickerRows } from '../zoneRow/zoneRows.ts';
import { ListSheet } from './ListSheet.tsx';
import { zonesIn } from './partLines.ts';

/** The event's Time zone, over the part it belongs to. */
export function ZoneSheet({
  value,
  start,
  typed,
  speech,
  onPick,
  onClose,
}: {
  value: string;
  /** Every zone says how far from UTC it is as the event starts. */
  start: Wall;
  typed?: string | undefined;
  speech: Speech;
  onPick: (zone: string) => void;
  onClose: () => void;
}) {
  const { t, language } = speech;
  const zones = zonesAtStart(zonesIn(language), start);

  return (
    <ListSheet
      title={t('eventForm.timeZone')}
      search={t('orgGeneral.searchTimezone')}
      found={(sought) => {
        const rows = pickerRows(zones, value, sought, language === 'es' ? 'en' : language);

        return {
          rows: rows.map(({ id, title, line }) => ({ key: id, title, line })),
          none: rows.length === 0 ? t('timeZone.noneMatch', { typed: sought.trim() }) : null,
        };
      }}
      value={value}
      least={64}
      typed={typed}
      speech={speech}
      onPick={onPick}
      onClose={onClose}
      testID="demo.editPart.zone"
    />
  );
}
