import { type PickerZone, pickerZones } from '@soirely/domain';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import { useNamedZones } from '../zoneCities.ts';
import { TextField } from './Field.tsx';
import { Glyph } from './Glyph.tsx';
import { PICKER_CHOICE } from './pickerChoice.ts';
import { PickerNoMatchLine, usePickerNoMatch } from './PickerNoMatchLine.tsx';
import { RadioMark } from './RadioMark.tsx';
import { useSearchedTop } from './searchedTop.ts';
import { Row, RowList } from './Summary.tsx';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

function heard(row: PickerZone): string {
  return row.line == null ? row.title : `${row.title}, ${row.line}`;
}

/** The shared list's rows in the shown language (sc-125903), found by `typed` as Account's list finds them, keeping the zone `held` as well as the one `chosen`. */
function useZoneRows(held: string, chosen: string, typed: string): PickerZone[] {
  const { t } = useTranslation();
  const { named, language } = useNamedZones();
  const offered = useMemo(() => Intl.supportedValuesOf('timeZone'), []);

  return useMemo(
    () =>
      pickerZones(offered, named, [held, chosen], typed, language, {
        was: (name) => t('timeZone.was', { name }),
        countryWas: (country, name) => t('timeZone.countryWas', { country, name }),
      }),
    [offered, named, held, chosen, typed, language, t],
  );
}

/** Organisation General's Time zone (sc-125903): the search, then Account's row for each zone found, the held one ticked. Rows are 64 with a line and 52 without, so they are measured, not fixed. */
export function ZoneSearchList({ held, ...picker }: ZonePickerProps & { held: string }) {
  const [typed, setTyped] = useState('');
  const rows = useZoneRows(held, picker.value, typed);

  return <ZonePickerList {...picker} typed={typed} onType={setTyped} rows={rows} />;
}

interface ZonePickerProps {
  value: string;
  search: string;
  testID: string;
  onChoose: (zone: string) => void;
}

export function ZonePickerList({
  value,
  search,
  testID,
  onChoose,
  startTyped = '',
  typed,
  onType,
  rows,
}: ZonePickerProps & {
  startTyped?: string;
  typed: string;
  onType: (typed: string) => void;
  rows: readonly PickerZone[];
}) {
  const none = usePickerNoMatch('timezone', typed, rows.length);
  const list = useSearchedTop(typed.trim());

  return (
    <View style={styles.fill}>
      <View style={styles.searchBox}>
        <TextField
          accessibilityLabel={search}
          placeholder={search}
          defaultValue={startTyped}
          onChangeText={onType}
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
      {none == null ? (
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(row) => row.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          // FocusedScreen already ends above the keys; the list's own keyboard inset would count them twice.
          automaticallyAdjustKeyboardInsets={false}
          style={styles.list}
          contentContainerStyle={styles.rows}
          ItemSeparatorComponent={Hairline}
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
      ) : (
        <View style={styles.rows}>
          <PickerNoMatchLine words={none} testID={`${testID}.noMatch`} />
        </View>
      )}
    </View>
  );
}

/** New event's and an event's Time zone lists: the same row, a radio for the held one, no search. */
export function ZoneChoices({
  held,
  value,
  testID,
  onPick,
  closesPicker = false,
}: {
  held: string;
  value: string;
  testID: string;
  onPick: (zone: string) => void;
  closesPicker?: boolean;
}) {
  const rows = useZoneRows(held, value, '');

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
              nativeID={closesPicker ? PICKER_CHOICE : undefined}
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
