import { countrySearch, foundingCurrencyWords } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  type FlatListInstance,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavAction, Progress, Question, WalkButton } from '../../components/CreateWalkParts.tsx';
import { Brings, WideCard } from '../../components/CreateWalkSteps.tsx';
import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { currentLocale } from '../../i18n/index.ts';
import {
  type Country,
  type Currencies,
  type Naming,
  STEPS,
  type Walk,
  countries,
  countryNoMatch,
  picked,
  rowLabel,
} from '../../kit/createWalk.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { NotAvailableLine } from './NotAvailableLine.tsx';
import { type NotAvailableOpening, continueFrom, dockHolds, notAvailableLine } from './rules.ts';

const PANEL = 760;
const LINE_ID = 'createWalk.notAvailable';

type Item = { kind: 'heading' } | { kind: 'country'; country: Country };

/** Step 2 of the walk with sc-150613's line, drawn alone: the product's step has no place for a line under the search. Back opens step 1 and Continue step 3 in the product's walk. */
export function NotAvailableWindow({
  opening,
  email,
  currencies,
  statusBar,
  onBack,
  onOnward,
  onClose,
}: {
  opening: NotAvailableOpening;
  email: string;
  currencies: Currencies | null;
  statusBar: 'light' | 'dark';
  onBack: (walk: Walk) => void;
  onOnward: (walk: Walk) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const locale = currentLocale();
  const naming = useMemo<Naming>(() => ({ locale, currencies }), [locale, currencies]);
  const [walk, setWalk] = useState(opening.walk);
  const [answer, setAnswer] = useState<object | undefined>(undefined);
  const [announce, setAnnounce] = useState(opening.announce);
  const [scrolled, setScrolled] = useState(false);
  const question = useRef<TextHandle>(null);
  const search = useRef<TextInputInstance>(null);
  const list = useRef<FlatListInstance>(null);
  const line = notAvailableLine(walk.country);
  const stepWords = t('steps.stepOf', { step: 2, steps: STEPS });

  useSystemBack(true, () => onBack(walk));

  useFocusEffect(
    useCallback(() => {
      if (phone) setStatusBarStyle('dark');
    }, [phone]),
  );

  useEffect(() => {
    if (!phone) return undefined;

    return () => setStatusBarStyle(statusBar);
  }, [phone, statusBar]);

  useEffect(() => {
    const wait = setTimeout(() => {
      if (opening.focus === 'search') search.current?.focus();
      else moveScreenReaderFocus(question.current);
    }, SETTLED_MS);

    return () => clearTimeout(wait);
  }, [opening.focus]);

  function pick(code: string): void {
    putKeysAway();
    setWalk((was) => picked(was, code));
    setAnnounce(true);
    setAnswer({});
  }

  function onContinue(): void {
    if (continueFrom(walk) === 'onward') {
      onOnward({ ...walk, query: '' });
      return;
    }
    if (phone) list.current?.scrollToOffset({ offset: 0, animated: !reduced });
    search.current?.focus();
  }

  const top = (
    <View style={styles.top}>
      <Question ref={question} words={t('createOrganisation.whereTitle')} size={phone ? 28 : 26} />
      <Search
        value={walk.query}
        field={search}
        described={line}
        onQuery={(query) => setWalk((was) => ({ ...was, query }))}
      />
      {!phone && line != null && (
        <NotAvailableLine words={line} announce={announce} answer={answer} testID={LINE_ID} />
      )}
    </View>
  );
  const countryList = (
    <CountryList
      walk={walk}
      naming={naming}
      listRef={list}
      header={phone ? top : null}
      toPick={opening.toPick}
      phone={phone}
      onPick={pick}
      onScrolled={setScrolled}
    />
  );
  const continueButton = (
    <WalkButton
      label={t('steps.continue')}
      reduced={reduced}
      height={phone ? tokens.sizeHitPhoneHero : tokens.sizeHitPhonePrimary}
      size={phone ? 16 : 15}
      full={phone}
      onPress={onContinue}
      testID="createWalk.primary"
    />
  );
  const cancel = (
    <NavAction
      label={t('createOrganisation.cancel')}
      onPress={onClose}
      testID="createWalk.cancel"
    />
  );

  if (phone) {
    const dock = dockHolds(walk);

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[StyleSheet.absoluteFill, styles.screen]}
      >
        <View style={styles.fill} accessibilityViewIsModal testID="createWalk">
          <View
            style={[
              styles.nav,
              { paddingTop: insets.top, minHeight: insets.top + tokens.sizeHit + tokens.spaceSm },
              scrolled && styles.navRuled,
            ]}
          >
            <View style={styles.navSide}>
              <NavAction
                label={t('steps.back')}
                back
                onPress={() => onBack(walk)}
                testID="createWalk.back"
              />
            </View>
            <Progress step={2} words={stepWords} align="center" duration={240} reduced={reduced} />
            <View style={[styles.navSide, styles.navEnd]}>{cancel}</View>
          </View>
          <View style={styles.fill}>{countryList}</View>
          <View style={[styles.foot, { paddingBottom: insets.bottom + tokens.spaceSm }]}>
            {dock === 'line' && line != null && (
              <NotAvailableLine
                words={line}
                announce={announce}
                answer={answer}
                size={14}
                testID={LINE_ID}
              />
            )}
            {dock === 'box' && <Brings walk={walk} naming={naming} />}
            {continueButton}
          </View>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} testID="createWalk">
      <Pressable
        style={[StyleSheet.absoluteFill, styles.scrim]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('createOrganisation.cancel')}
        testID="createWalk.scrim"
      />
      <View
        style={[styles.room, kind === 'tabletLandscape' ? styles.roomSideways : styles.roomUpright]}
        pointerEvents="box-none"
      >
        <View
          style={[styles.panel, { width: Math.min(PANEL, width - 2 * tokens.space3xl) }]}
          accessibilityViewIsModal
        >
          <View style={styles.panelClip}>
            <WideCard walk={walk} email={email} naming={naming} />
            <View style={styles.side}>
              <View style={styles.sideTop}>
                <Progress
                  step={2}
                  words={stepWords}
                  align="flex-start"
                  duration={tokens.motionBase}
                  reduced={reduced}
                />
                {cancel}
              </View>
              {top}
              <View style={styles.listBox}>{countryList}</View>
              <View style={styles.pair}>
                <WalkButton
                  label={t('steps.back')}
                  kind="secondary"
                  reduced={reduced}
                  height={tokens.sizeHitPhonePrimary}
                  size={15}
                  full={false}
                  onPress={() => onBack(walk)}
                  testID="createWalk.back"
                />
                {continueButton}
              </View>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function Search({
  value,
  field,
  described,
  onQuery,
}: {
  value: string;
  field: RefObject<TextInputInstance | null>;
  described: string | null;
  onQuery: (query: string) => void;
}) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const words = t('countryPicker.search');

  return (
    <View style={[styles.search, focused && styles.searchFocused]}>
      <Glyph name="search" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
      <TextField
        maxFontSizeMultiplier={2}
        ref={field}
        value={value}
        onChangeText={onQuery}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={() => putKeysAway()}
        placeholder={words}
        placeholderTextColor={tokens.colorInkSecondary}
        clearButtonMode="always"
        returnKeyType="search"
        autoCorrect={false}
        spellCheck={false}
        autoCapitalize="none"
        accessibilityRole="search"
        accessibilityLabel={words}
        accessibilityHint={described ?? undefined}
        style={styles.searchInput}
        testID="createWalk.search"
      />
    </View>
  );
}

function CountryList({
  walk,
  naming,
  listRef,
  header,
  toPick,
  phone,
  onPick,
  onScrolled,
}: {
  walk: Walk;
  naming: Naming;
  listRef: RefObject<FlatListInstance | null>;
  header: ReactNode;
  toPick: boolean;
  phone: boolean;
  onPick: (code: string) => void;
  onScrolled: (scrolled: boolean) => void;
}) {
  const { t } = useTranslation();
  const all = countries(naming.locale);
  const searching = walk.query.trim() !== '';
  const shown = searching ? countrySearch(all, walk.query, naming.locale) : all;
  const items: readonly Item[] = [
    { kind: 'heading' },
    ...shown.map((country): Item => ({ kind: 'country', country })),
  ];
  const noMatch = countryNoMatch(walk.query, shown.length, t);
  const device = all.find((country) => country.code === walk.device.country) ?? null;
  const [heights, setHeights] = useState({ header: 0, heading: 0, row: 0, list: 0 });
  const placed = useRef(false);

  useEffect(() => {
    const { header: top, heading, row, list } = heights;
    if (!toPick || placed.current || searching || row === 0 || list === 0) return undefined;
    const index = all.findIndex((country) => country.code === walk.country);
    if (index < 0 || walk.country === device?.code) return undefined;
    const wait = setTimeout(() => {
      placed.current = true;
      const middle = top + heading + index * row + row / 2;
      listRef.current?.scrollToOffset({ offset: Math.max(0, middle - list / 2), animated: false });
    }, tokens.motionFast);

    return () => clearTimeout(wait);
  }, [heights, toPick, searching, all, walk.country, device?.code, listRef]);

  const measure = (part: keyof typeof heights, height: number) =>
    setHeights((was) => (was[part] === height ? was : { ...was, [part]: height }));

  return (
    <FlatList
      ref={listRef}
      data={items}
      keyExtractor={(item) => (item.kind === 'heading' ? 'all' : item.country.code)}
      renderItem={({ item, index }) =>
        item.kind === 'heading' ? (
          searching ? (
            <View />
          ) : (
            <View onLayout={(event) => measure('heading', event.nativeEvent.layout.height)}>
              <GroupHeading words={t('createOrganisation.allCountries')} />
            </View>
          )
        ) : (
          <View
            onLayout={(event) => {
              if (index === 1) measure('row', event.nativeEvent.layout.height);
            }}
          >
            <CountryRow
              country={item.country}
              naming={naming}
              picked={walk.country === item.country.code}
              ruled={index < items.length - 1}
              onPick={onPick}
            />
          </View>
        )
      }
      ListHeaderComponent={
        <View
          style={styles.header}
          onLayout={(event) => measure('header', event.nativeEvent.layout.height)}
        >
          {header}
          {!searching && device != null && (
            <View style={styles.deviceGroup}>
              <GroupHeading words={t('createOrganisation.fromDevice')} first />
              <CountryRow
                country={device}
                naming={naming}
                picked={walk.country === device.code}
                ruled={false}
                onPick={onPick}
              />
            </View>
          )}
        </View>
      }
      ListFooterComponent={
        noMatch == null ? undefined : (
          <Text size={15} weight="medium" muted style={styles.noMatch}>
            {noMatch}
          </Text>
        )
      }
      stickyHeaderIndices={[1]}
      style={styles.fill}
      contentContainerStyle={phone && styles.phoneList}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      initialNumToRender={250}
      onLayout={(event) => measure('list', event.nativeEvent.layout.height)}
      onScroll={(event) => onScrolled(event.nativeEvent.contentOffset.y > 0)}
      testID="createWalk.countries"
    />
  );
}

function GroupHeading({ words, first = false }: { words: string; first?: boolean }) {
  return (
    <View style={[styles.group, first && styles.groupFirst]}>
      <Text
        maxFontSizeMultiplier={2}
        size={12.5}
        weight="semibold"
        muted
        accessibilityRole="header"
        style={styles.groupWords}
      >
        {words}
      </Text>
    </View>
  );
}

function CountryRow({
  country,
  naming,
  picked: isPicked,
  ruled,
  onPick,
}: {
  country: Country;
  naming: Naming;
  picked: boolean;
  ruled: boolean;
  onPick: (code: string) => void;
}) {
  const { t } = useTranslation();
  const currency = foundingCurrencyWords(country.code, naming.currencies, naming.locale, t);

  return (
    <Pressable
      onPress={() => onPick(country.code)}
      style={({ pressed }) => [
        styles.row,
        isPicked ? styles.rowPicked : ruled && styles.rowRuled,
        pressed && !isPicked && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={rowLabel(country, naming, t)}
      accessibilityState={{ selected: isPicked }}
      testID={`createWalk.country.${country.code}`}
    >
      <View style={styles.rowWords}>
        <Text maxFontSizeMultiplier={2} size={16} weight="semibold" accessible={false}>
          {country.name}
        </Text>
        {currency != null && (
          <Text maxFontSizeMultiplier={2} size={13.5} weight="medium" muted accessible={false}>
            {currency.words}
          </Text>
        )}
      </View>
      {isPicked && (
        <View
          style={styles.disc}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Glyph name="tick" size={15} ink={tokens.colorInkOnDark} weight={3} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { backgroundColor: tokens.colorCard },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    backgroundColor: tokens.colorCard,
  },
  navRuled: { borderBottomColor: tokens.colorBorder },
  navSide: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  navEnd: { justifyContent: 'flex-end' },
  top: { gap: 18 },
  header: { gap: tokens.spaceXl, paddingTop: tokens.spaceLg },
  phoneList: { paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceLg },
  foot: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    backgroundColor: tokens.colorCard,
  },
  scrim: { backgroundColor: tokens.scrimDialog },
  room: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.space3xl,
  },
  roomSideways: { paddingTop: 42, paddingBottom: 32 },
  roomUpright: { paddingTop: 60, paddingBottom: 44 },
  panel: {
    flexShrink: 1,
    height: 658,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.dialog.ios,
    elevation: tokens.elevationNative.dialog.android.elevation,
  },
  panelClip: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: tokens.space3xl,
  },
  side: {
    flex: 1,
    minWidth: 0,
    paddingVertical: tokens.space4xl,
    paddingHorizontal: 32,
    gap: 18,
  },
  sideTop: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listBox: { flex: 1, overflow: 'hidden' },
  pair: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceLg },
  deviceGroup: { gap: tokens.spaceSm },
  group: { paddingTop: 13, paddingBottom: tokens.spaceXxs, backgroundColor: tokens.colorCard },
  groupFirst: { paddingTop: 0, paddingBottom: 0 },
  groupWords: {
    lineHeight: 12.5 * 1.2,
    letterSpacing: 12.5 * 0.08,
    textTransform: 'uppercase',
  },
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceHair,
    paddingVertical: tokens.spaceSm,
  },
  rowRuled: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  rowPicked: {
    minHeight: 62,
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: 14,
    backgroundColor: tokens.colorAccentTint,
  },
  rowPressed: { backgroundColor: tokens.colorInset },
  rowWords: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  disc: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccent,
  },
  search: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spaceLg,
    borderRadius: tokens.spaceLg,
    backgroundColor: tokens.colorInset,
  },
  searchFocused: {
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    paddingLeft: tokens.spaceLg - 2,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    paddingHorizontal: 0,
    paddingVertical: 0,
    paddingRight: tokens.spaceSm,
    borderWidth: 0,
    backgroundColor: 'transparent',
    fontSize: 15,
  },
  noMatch: { paddingTop: tokens.spaceXxl, textAlign: 'center' },
});
