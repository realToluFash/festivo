import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { LIFT } from '../../components/keyboardWatch.ts';
import type { Choice, Picked } from '../../components/OrganisationPicker.tsx';
import { PICKER_CHOICE } from '../../components/pickerChoice.ts';
import { Row } from '../../components/Summary.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import { PickerNoMatchLine, useNoMatchReadOut } from './PickerNoMatchLine.tsx';
import { pickerNoMatch } from './pickerNoMatch.ts';

/** A row of 52 and the hairline under it, so the list can open on the current choice. */
const ROW = 53;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** PickerList with its no-match line (sc-200765), until dev builds it in. */
export function PickerSearchList({
  field,
  choices,
  search,
  startTyped = '',
  testID,
  value,
  onChoose,
}: {
  field: Picked;
  choices: readonly Choice[];
  search: string;
  startTyped?: string;
  testID: string;
  value: string;
  onChoose: (code: string) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const [needle, setNeedle] = useState(startTyped);
  const wanted = needle.trim().toLocaleLowerCase(locale);
  const shown =
    wanted === ''
      ? choices
      : choices.filter((choice) =>
          [choice.name, choice.words ?? ''].some((said) =>
            said.toLocaleLowerCase(locale).includes(wanted),
          ),
        );
  const none = pickerNoMatch(field, needle, shown.length, t, locale);
  const [current] = useState(() =>
    startTyped === '' ? choices.findIndex((choice) => choice.code === value) : -1,
  );
  useNoMatchReadOut(none, needle);

  return (
    <View style={styles.fill}>
      <View style={styles.searchBox}>
        <TextField
          accessibilityLabel={search}
          placeholder={search}
          defaultValue={startTyped}
          onChangeText={setNeedle}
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
        data={shown}
        keyExtractor={(choice) => choice.code}
        getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })}
        initialScrollIndex={current > 2 ? current - 2 : undefined}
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
          const on = item.code === value;

          return (
            <Row
              title={item.name}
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
              onPress={() => onChoose(item.code)}
              accessibilityLabel={item.name}
              accessibilityState={{ selected: on }}
              nativeID={PICKER_CHOICE}
              testID={`${testID}.${item.code}`}
            />
          );
        }}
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
