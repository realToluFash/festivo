import { useState } from 'react';
import { View } from 'react-native';

import { RadioMark } from '../../components/RadioMark.tsx';
import { Row, RowList } from '../../components/Summary.tsx';
import type { ZoneRow } from '@soirely/domain';

import { ZonePickerList } from '../../components/ZoneLists.tsx';

import { pickerRows, type ShownZone, ZONE_LISTS, type ZoneLanguage } from './zoneRows.ts';

function heard(row: ShownZone): string {
  return row.line == null ? row.title : `${row.title}, ${row.line}`;
}

/** Organisation General's Time zone (sc-125903): the search, then Account's row for each zone found, the held one ticked. */
export function ZoneSearchList({
  value,
  search,
  language = 'en',
  startTyped = '',
  testID,
  onChoose,
}: {
  value: string;
  search: string;
  language?: ZoneLanguage;
  startTyped?: string;
  testID: string;
  onChoose: (zone: string) => void;
}) {
  const [typed, setTyped] = useState(startTyped);
  const rows = pickerRows(ZONE_LISTS[language], value, typed, language);

  return (
    <ZonePickerList
      value={value}
      search={search}
      testID={testID}
      onChoose={onChoose}
      startTyped={startTyped}
      typed={typed}
      onType={setTyped}
      rows={rows}
    />
  );
}

/** New event's and an event's Time zone lists: the same row, a radio for the held one, no search; `list` carries the offsets at the event's start. */
export function ZoneChoices({
  zones,
  value,
  language = 'en',
  list = ZONE_LISTS[language],
  testID,
  onPick,
}: {
  zones: readonly string[];
  value: string;
  language?: ZoneLanguage;
  list?: readonly ZoneRow[];
  testID: string;
  onPick: (zone: string) => void;
}) {
  const offered = list.filter((zone) => zones.includes(zone.id) || zone.id === value);
  const rows = pickerRows(offered, value, '', language);

  return (
    <View accessibilityRole="radiogroup">
      <RowList
        items={rows.map((row) => ({
          key: row.id,
          row: (
            <Row
              title={row.title}
              line={row.line ?? undefined}
              trail={<RadioMark on={row.id === value} />}
              accent={row.id === value}
              onPress={() => onPick(row.id)}
              accessibilityLabel={heard(row)}
              accessibilityRole="radio"
              accessibilityState={{ checked: row.id === value }}
              testID={`${testID}.${row.id}`}
            />
          ),
        }))}
      />
    </View>
  );
}
