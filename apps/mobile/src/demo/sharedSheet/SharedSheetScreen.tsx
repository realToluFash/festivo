import { type EventType, foldedName } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currencyMatches } from '../../components/currencyMatches.ts';
import { SearchField } from '../../components/EventsSearch.tsx';
import { TextField } from '../../components/Field.tsx';
import { Legend } from '../../components/FormLayers.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import { EventField, SelectBox } from '../events/EventEdits.tsx';
import { TYPE_WORDS, currencyRows } from '../events/EventsSample.ts';
import { W, say } from '../events/EventsWords.ts';
import { currencyShown } from '../events/readableLabels.ts';
import { GW, type GuestGroup, fullGroups, groupOptions, returnPick } from '../guests/GuestNeeds.ts';
import { GroupField } from '../guests/GuestNeedsParts.tsx';
import { W as GuestW } from '../guests/GuestsWords.ts';
import { ZONE_LISTS, pickerRows } from '../zoneRow/zoneRows.ts';
import { type SheetRow, SharedSheet } from './SharedSheetLayer.tsx';
import {
  type FormValues,
  type PickerKey,
  type SheetState,
  boxesOf,
  chosenAt,
  openingOf,
  searchHeight,
  sheetFocus,
} from './sharedSheetRules.ts';

const FORM_WIDTH = 560;
const TABLET = 700;
const TYPES = Object.keys(TYPE_WORDS) as EventType[];
const ZONES = ZONE_LISTS.en;
const CURRENCIES = currencyRows('');

type Caret = 'name' | 'guest' | 'box' | null;

const TITLES: Record<PickerKey, string> = {
  type: W.type,
  zone: W.timeZone,
  currency: W.currency,
  group: GW.group,
};

/** New event's Event type, Time zone and Currency and Add guest's Group, each opening sc-190499's shared sheet over the form. Sample data only; nothing is saved or sent. */
export function SharedSheetScreen({
  state,
  picker,
}: {
  state: SheetState;
  picker: PickerKey | null;
}) {
  const opening = openingOf(state, picker);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const tablet = window.width >= TABLET;
  const [values, setValues] = useState<FormValues>(opening.values);
  const [open, setOpen] = useState<PickerKey | null>(opening.open);
  const [typed, setTyped] = useState(opening.typed);
  const [takesCaret, setTakesCaret] = useState(false);
  const [caret, setCaret] = useState<Caret>(opening.focused);
  const [keysUp, setKeysUp] = useState(false);
  const [returned, setReturned] = useState<PickerKey | null>(null);
  const [toEnd, setToEnd] = useState(opening.toEnd);
  const groups: readonly GuestGroup[] = opening.noGroups ? [] : fullGroups();
  const name = useRef<TextInputInstance>(null);
  const guest = useRef<TextInputInstance>(null);
  const box = useRef<TextInputInstance>(null);
  const typeOpener = useRef<ViewInstance>(null);
  const zoneOpener = useRef<ViewInstance>(null);
  const currencyOpener = useRef<ViewInstance>(null);
  const groupOpener = useRef<ViewInstance>(null);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      setKeysUp(true);
      if (box.current?.isFocused() === true) setCaret('box');
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeysUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  useEffect(() => {
    if (open == null || !takesCaret) return;
    const later = setTimeout(() => {
      box.current?.focus();
      setCaret('box');
    }, 0);
    return () => clearTimeout(later);
  }, [open, takesCaret]);

  const openSheet = (next: PickerKey) => {
    const holding = Keyboard.isVisible() || caret === 'name' || caret === 'guest';
    const target = holding ? sheetFocus(boxesOf(next)) : null;
    if (holding && target == null) {
      name.current?.blur();
      guest.current?.blur();
      Keyboard.dismiss();
    }
    setTyped('');
    setReturned(null);
    setTakesCaret(target != null);
    setOpen(next);
  };
  const close = () => {
    const opener = open;
    Keyboard.dismiss();
    setOpen(null);
    setTyped('');
    setTakesCaret(false);
    setToEnd(false);
    setCaret((was) => (was === 'box' ? null : was));
    if (opener == null) return;
    setReturned(opener);
    const back = {
      type: typeOpener,
      zone: zoneOpener,
      currency: currencyOpener,
      group: groupOpener,
    };
    setTimeout(() => moveScreenReaderFocus(back[opener].current), 300);
  };
  const choose = (change: Partial<FormValues>) => {
    setValues((was) => ({ ...was, ...change }));
    close();
  };
  const boxFocus = {
    onFocus: () => setCaret('box'),
    onBlur: () => setCaret((was) => (was === 'box' ? null : was)),
  };

  const zone = ZONES.find((one) => one.id === values.zone);
  const group = groups.find((one) => one.id === values.group);
  const groupWords = group?.name ?? (values.group?.startsWith('g-') === true ? null : values.group);

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        testID="demo.sharedSheet.scroll"
      >
        <NavBar />
        <View style={[styles.form, tablet && styles.formTablet]}>
          <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
            {`Shared sheet · ${tablet ? 'iPad' : 'phone'}, ${Math.round(window.width)} wide`}
          </Text>
          <Legend text={W.newEvent} />
          <EventField label={W.eventName}>
            <BoxField
              ref={name}
              value={values.name}
              onChangeText={(next) => setValues((was) => ({ ...was, name: next }))}
              onFocus={() => setCaret('name')}
              onBlur={() => setCaret((was) => (was === 'name' ? null : was))}
              autoFocus={opening.focused === 'name'}
              autoCorrect={false}
              accessibilityLabel={W.eventName}
              testID="demo.sharedSheet.name"
            />
          </EventField>
          <EventField label={W.type}>
            <SelectBox
              ref={typeOpener}
              label={W.type}
              value={values.type === '' ? null : (TYPE_WORDS[values.type as EventType] ?? null)}
              placeholder={W.typePlaceholder}
              onPress={() => openSheet('type')}
              testID="demo.sharedSheet.type"
            />
          </EventField>
          <EventField label={W.timeZone}>
            <SelectBox
              ref={zoneOpener}
              label={W.timeZone}
              value={zone == null ? values.zone : `${zone.city} · ${zone.country}`}
              onPress={() => openSheet('zone')}
              testID="demo.sharedSheet.zone"
            />
          </EventField>
          <EventField label={W.currency}>
            <SelectBox
              ref={currencyOpener}
              label={W.currency}
              value={currencyShown(values.currency)}
              placeholder={W.currencyBlank}
              onPress={() => openSheet('currency')}
              testID="demo.sharedSheet.currency"
            />
          </EventField>

          <Legend text={GuestW.addGuest} />
          <EventField label={GuestW.fullName}>
            <TextField
              ref={guest}
              value={values.guest}
              onChangeText={(next) => setValues((was) => ({ ...was, guest: next }))}
              onFocus={() => setCaret('guest')}
              onBlur={() => setCaret((was) => (was === 'guest' ? null : was))}
              autoFocus={opening.focused === 'guest'}
              autoCapitalize="words"
              autoCorrect={false}
              accessibilityLabel={GuestW.fullName}
              testID="demo.sharedSheet.guest"
            />
          </EventField>
          <GroupField
            value={groupWords}
            isNew={group == null && groupWords != null}
            error={null}
            onOpen={() => openSheet('group')}
            fieldRef={groupOpener}
            testID="demo.sharedSheet.group"
          />

          <DemoOnly title="Where the keys and the caret are, as the sheet opens and closes. Sample data only; nothing is saved or sent.">
            <Text
              size={tokens.typeSmall.size}
              style={[styles.secondary, styles.readout]}
              testID="demo.sharedSheet.readout"
            >
              {[
                `Keyboard: ${keysUp ? 'up' : 'down'}`,
                `Caret: ${caretWords(caret, open)}`,
                `Event name draft: ${values.name === '' ? 'empty' : `“${values.name}”`}`,
                `Focus returned to: ${returned == null ? 'nothing closed yet' : TITLES[returned]}`,
              ].join('\n')}
            </Text>
          </DemoOnly>
        </View>
      </ScrollView>

      {open != null && (
        <Sheet
          picker={open}
          values={values}
          typed={typed}
          groups={groups}
          toEnd={toEnd && open === opening.open}
          takesCaret={takesCaret}
          box={box}
          boxFocus={boxFocus}
          onTyped={setTyped}
          onChoose={choose}
          onClose={close}
        />
      )}
    </View>
  );
}

function caretWords(caret: Caret, open: PickerKey | null): string {
  if (caret === 'name') return W.eventName;
  if (caret === 'guest') return GuestW.fullName;
  if (caret === 'box') return open == null ? 'the sheet’s box' : `${TITLES[open]}’s box`;
  return 'nowhere';
}

function Sheet({
  picker,
  values,
  typed,
  groups,
  toEnd,
  takesCaret,
  box,
  boxFocus,
  onTyped,
  onChoose,
  onClose,
}: {
  picker: PickerKey;
  values: FormValues;
  typed: string;
  groups: readonly GuestGroup[];
  toEnd: boolean;
  takesCaret: boolean;
  box: RefObject<TextInputInstance | null>;
  boxFocus: { onFocus: () => void; onBlur: () => void };
  onTyped: (typed: string) => void;
  onChoose: (change: Partial<FormValues>) => void;
  onClose: () => void;
}) {
  const testID = `demo.sharedSheet.${picker}Sheet`;
  const { fontScale } = useWindowDimensions();
  const search = (label: string) => (
    <View style={styles.search}>
      <SearchField
        ref={box}
        typed={typed}
        off={false}
        width={null}
        height={searchHeight(fontScale)}
        onTyped={onTyped}
        onSearch={() => undefined}
        onClear={() => onTyped('')}
        label={label}
        testID={`${testID}.search`}
      />
    </View>
  );

  if (picker === 'type') {
    const shown = TYPES.filter((one) => foldedName(TYPE_WORDS[one]).includes(foldedName(typed)));
    return (
      <SharedSheet
        picker={picker}
        title={W.type}
        cancel={W.cancel}
        onClose={onClose}
        box={search(W.searchTypes)}
        query={typed}
        takesCaret={takesCaret}
        rows={shown.map((one) => ({
          key: one,
          title: TYPE_WORDS[one],
          on: one === values.type,
          mark: 'radio',
          onPress: () => onChoose({ type: one }),
          testID: `${testID}.${one}`,
        }))}
        chosen={chosenAt<string>(shown, values.type === '' ? null : values.type)}
        testID={testID}
      />
    );
  }

  if (picker === 'zone') {
    const rows = pickerRows(ZONES, values.zone, '', 'en');
    return (
      <SharedSheet
        picker={picker}
        title={W.timeZone}
        cancel={W.cancel}
        onClose={onClose}
        rows={rows.map((row) => ({
          key: row.id,
          title: row.title,
          ...(row.line == null ? {} : { line: row.line }),
          on: row.id === values.zone,
          mark: 'radio',
          onPress: () => onChoose({ zone: row.id }),
          testID: `${testID}.${row.id}`,
        }))}
        chosen={chosenAt(
          rows.map((row) => row.id),
          values.zone,
        )}
        toEnd={toEnd}
        testID={testID}
      />
    );
  }

  if (picker === 'currency') {
    const { shown, unmatched } = currencyMatches(CURRENCIES, typed);
    return (
      <SharedSheet
        picker={picker}
        title={W.currency}
        cancel={W.cancel}
        onClose={onClose}
        box={search(W.searchCurrencies)}
        query={typed}
        takesCaret={takesCaret}
        rows={shown.map((one) => ({
          key: one.code,
          title: currencyShown(one.code) ?? one.code,
          on: one.code === values.currency,
          mark: 'radio',
          onPress: () => onChoose({ currency: one.code }),
          testID: `${testID}.${one.code}`,
        }))}
        chosen={chosenAt(
          shown.map((one) => one.code),
          values.currency === '' ? null : values.currency,
        )}
        empty={
          unmatched == null ? null : (
            <NoCurrency unmatched={unmatched} onClear={() => onTyped('')} testID={testID} />
          )
        }
        testID={testID}
      />
    );
  }

  const options = groupOptions(groups, typed);
  const rows: SheetRow[] = [
    ...(typed.trim() === ''
      ? [
          {
            key: 'none',
            title: GW.noGroup,
            on: values.group == null,
            mark: 'tick' as const,
            onPress: () => onChoose({ group: null }),
            testID: `${testID}.none`,
          },
        ]
      : []),
    ...options.groups.map((one) => ({
      key: one.id,
      title: one.name,
      count: GW.people(one.people),
      on: one.id === values.group,
      mark: 'tick' as const,
      onPress: () => onChoose({ group: one.id }),
      testID: `${testID}.${one.id}`,
    })),
    ...(options.create == null
      ? []
      : [
          {
            key: 'create',
            title: GW.createNamed(options.create),
            count: GW.newGroup,
            on: false,
            mark: 'create' as const,
            onPress: () => onChoose({ group: options.create }),
            testID: `${testID}.create`,
          },
        ]),
  ];

  return (
    <SharedSheet
      picker={picker}
      title={GW.group}
      cancel={W.cancel}
      onClose={onClose}
      line={
        values.guest.trim() === '' ? null : (
          <Text size={14.5} weight="medium" style={styles.secondary}>
            {GW.forWhom(values.guest.trim())}
          </Text>
        )
      }
      query={typed}
      takesCaret={takesCaret}
      box={
        <TextField
          ref={box}
          value={typed}
          onChangeText={onTyped}
          onSubmitEditing={() => {
            const result = returnPick(groups, typed);
            if ('pick' in result) {
              const pick = result.pick;
              onChoose({ group: pick == null ? null : 'id' in pick ? pick.id : pick.name });
            }
          }}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          submitBehavior="submit"
          placeholder={GW.chooseOrType}
          accessibilityLabel={GW.chooseOrType}
          testID={`${testID}.field`}
          {...boxFocus}
        />
      }
      rows={rows}
      chosen={chosenAt(
        rows.map((row) => row.key),
        values.group ?? (typed.trim() === '' ? 'none' : null),
      )}
      testID={testID}
    />
  );
}

function NoCurrency({
  unmatched,
  onClear,
  testID,
}: {
  unmatched: string;
  onClear: () => void;
  testID: string;
}) {
  useReadOut(say.noCurrency(unmatched));

  return (
    <View style={styles.none} testID={`${testID}.none`}>
      <Text size={15} weight="medium">
        {say.noCurrency(unmatched)}
      </Text>
      <TextAction label={W.clearSearch} onPress={onClear} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorPage },
  form: {
    width: '100%',
    gap: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceLg,
  },
  formTablet: { maxWidth: FORM_WIDTH, alignSelf: 'center' },
  secondary: { color: tokens.colorInkSecondary },
  readout: { lineHeight: tokens.typeSmall.size * 1.5 },
  search: { flexDirection: 'row' },
  none: { gap: tokens.spaceSm, paddingVertical: tokens.spaceLg },
});
