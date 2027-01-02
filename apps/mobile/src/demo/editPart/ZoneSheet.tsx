import { type Wall, zonesAtStart } from '../events/startOffsets.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { pickerRows } from '../zoneRow/zoneRows.ts';
import { ListSheet } from './ListSheet.tsx';
import { zonesIn } from './partLines.ts';

/** The event's Time zone, over the part it belongs to: the whole list with no search, which Account and the organisation's General have (sc-190508). */
export function ZoneSheet({
  value,
  start,
  speech,
  onPick,
  onClose,
}: {
  value: string;
  /** Every zone says how far from UTC it is as the event starts. */
  start: Wall;
  speech: Speech;
  onPick: (zone: string) => void;
  onClose: () => void;
}) {
  const { t, language } = speech;
  const zones = zonesAtStart(zonesIn(language), start);

  return (
    <ListSheet
      title={t('eventForm.timeZone')}
      found={() => ({
        rows: pickerRows(zones, value, '', language).map(({ id, title, line }) => ({
          key: id,
          title,
          line,
        })),
        none: null,
      })}
      value={value}
      least={64}
      speech={speech}
      onPick={onPick}
      onClose={onClose}
      testID="demo.editPart.zone"
    />
  );
}
