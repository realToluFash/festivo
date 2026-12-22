import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { LIFT } from '../../components/keyboardWatch.ts';
import { PICKER_CHOICE } from '../../components/pickerChoice.ts';
import { RadioMark } from '../../components/RadioMark.tsx';
import { Row, RowList } from '../../components/Summary.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import type { ZoneRow } from '@soirely/domain';

import { PickerNoMatchLine, useNoMatchReadOut } from '../settings/PickerNoMatchLine.tsx';
import { pickerNoMatch } from '../settings/pickerNoMatch.ts';
import { pickerRows, type ShownZone, ZONE_LISTS, type ZoneLanguage } from './zoneRows.ts';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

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
  const { t } = useTranslation();
  const [typed, setTyped] = useState(startTyped);
  const rows = pickerRows(ZONE_LISTS[language], value, typed, language);
  const none = pickerNoMatch('timezone', typed, rows.length, t, currentLocale());
  useNoMatchReadOut(none, typed);

  return (
    <View style={styles.fill}>
      <View style={styles.searchBox}>
        <TextField
          accessibilityLabel={search}
          placeholder={search}
          defaultValue={startTyped}
          onChangeText={setTyped}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="search"
          style={styles.search}
          testID={`${testID}.search`}
        />
        <View style={styles.searchMark} pointerEvents="none" {...hidden}>
          <Glyph name="search" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
        </View>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={LIFT.adjustScrollInsets}
        style={styles.list}
        contentContainerStyle={styles.rows}
        ItemSeparatorComponent={Hairline}
        ListEmptyComponent={
          none == null ? undefined : <PickerNoMatchLine words={none} testID={`${testID}.noMatch`} />
        }
        renderItem={({ item }) => {
          const on = item.id === value;

          return (
            <Row
              title={item.title}
              line={item.line ?? undefined}
              weight={on ? 'semibold' : 'medium'}
              accent={on}
              pad={tokens.spaceSm}
              trail={
                on ? (
                  <View {...hidden}>
                    <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} />
                  </View>
                ) : undefined
              }
              onPress={() => onChoose(item.id)}
              accessibilityLabel={heard(item)}
              accessibilityState={{ selected: on }}
              nativeID={PICKER_CHOICE}
              testID={`${testID}.${item.id}`}
            />
          );
        }}
      />
    </View>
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

function Hairline() {
  return <View style={styles.hairline} />;
}

const styles = StyleSheet.create({
  fill: { flexShrink: 1, flexGrow: 1, minHeight: 0 },
  searchBox: {
    paddingTop: tokens.spaceLg,
    paddingBottom: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
  },
  search: { minHeight: 48, paddingLeft: 44 },
  searchMark: {
    position: 'absolute',
    left: tokens.spaceXxl + tokens.spaceLg,
    top: tokens.spaceLg,
    bottom: tokens.spaceSm,
    justifyContent: 'center',
  },
  list: { flexGrow: 0, flexShrink: 1 },
  rows: { paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.space5xl },
  hairline: { height: 1, backgroundColor: tokens.colorBorder },
});
