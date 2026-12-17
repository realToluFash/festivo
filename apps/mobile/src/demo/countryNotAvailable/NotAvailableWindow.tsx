import { countrySearch, foundingCurrencyWords, newOrganisationEntered } from '@soirely/domain';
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

import { AskLayer } from '../../components/AskLayer.tsx';
import {
  NavAction,
  Progress,
  Question,
  TWICE,
  WalkButton,
} from '../../components/CreateWalkParts.tsx';
import { Brings, type Look, NameStep, WideCard } from '../../components/CreateWalkSteps.tsx';
import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { putKeysAway, useKeysUp } from '../../components/keyboardWatch.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus, useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { currentLocale } from '../../i18n/index.ts';
import {
  type Country,
  type Currencies,
  type Naming,
  STEPS,
  type Walk,
  back,
  countries,
  countryNoMatch,
  forward,
  offsetToPick,
  picked,
  rowLabel,
  scrollsToPick,
  typed,
} from '../../kit/createWalk.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { weight } from '../../theme/fonts.ts';
import { tokens } from '../../theme/tokens.ts';
import { NotAvailableLine } from './NotAvailableLine.tsx';
import {
  type Landing,
  type NotAvailableOpening,
  continueFrom,
  dockHolds,
  notAvailable,
} from './rules.ts';

const PANEL = 760;
const LINE_ID = 'createWalk.notAvailable';

type Item = { kind: 'heading' } | { kind: 'country'; country: Country };

/** Steps 1 and 2 of the walk with sc-150613's line, drawn alone: the product's step 2 has no place for a line under the search, so on this path step 2 is always this one. Another country's Continue opens step 3. */
export function NotAvailableWindow({
  opening,
  email,
  currencies,
  statusBar,
  onOnward,
  onClose,
}: {
  opening: NotAvailableOpening;
  email: string;
  currencies: Currencies | null;
  statusBar: 'light' | 'dark';
  onOnward: (walk: Walk) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keysUp = useKeysUp();
  const readerOn = useScreenReaderOn();
  const [searchFocused, setSearchFocused] = useState(false);
  const locale = currentLocale();
  const naming = useMemo<Naming>(() => ({ locale, currencies }), [locale, currencies]);
  const look = useMemo<Look>(() => ({ phone, large: false, sideways: false }), [phone]);
  const [walk, setWalk] = useState(opening.walk);
  const [answer, setAnswer] = useState<object | undefined>(undefined);
  const [announce, setAnnounce] = useState(opening.announce);
  const [scrolled, setScrolled] = useState(false);
  const [asking, setAsking] = useState(false);
  const [landing, setLanding] = useState({ to: opening.focus, count: 0 });
  const question = useRef<TextHandle>(null);
  const name = useRef<TextInputInstance>(null);
  const search = useRef<TextInputInstance>(null);
  const list = useRef<FlatListInstance>(null);
  const step = walk.step === 1 ? 1 : 2;
  const line = step === 2 && notAvailable(walk.country) ? t('forms.countryNotReleased') : null;
  const searching = walk.query.trim() !== '';
  const stepWords = t('steps.stepOf', { step, steps: STEPS });

  function land(to: Landing): void {
    setLanding((now) => ({ to, count: now.count + 1 }));
  }

  function cancel(): void {
    if (newOrganisationEntered(walk)) setAsking(true);
    else onClose();
  }

  function goBack(): void {
    setWalk(back(walk));
    setScrolled(false);
    land('question');
  }

  useSystemBack(true, () => {
    if (asking) setAsking(false);
    else if (step === 1) cancel();
    else goBack();
  });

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
      if (landing.to === 'search') search.current?.focus();
      else if (landing.to === 'name') name.current?.focus();
      else moveScreenReaderFocus(question.current);
    }, SETTLED_MS);

    return () => clearTimeout(wait);
  }, [landing]);

  function pick(code: string): void {
    putKeysAway();
    setWalk((was) => picked(was, code));
    setAnnounce(true);
    setAnswer({});
  }

  function onContinue(): void {
    if (step === 1) {
      const next = forward(walk, t);
      setWalk(next);
      setAnswer({});
      if (next.step === 1) {
        land('name');
        return;
      }

      putKeysAway();
      setAnnounce(false);
      setScrolled(false);
      land('question');
      return;
    }
    if (continueFrom(walk) === 'onward') {
      onOnward({ ...walk, query: '' });
      return;
    }
    if (phone) list.current?.scrollToOffset({ offset: 0, animated: !reduced });
    search.current?.focus();
  }

  const nameStep = (
    <NameStep
      walk={walk}
      look={look}
      naming={naming}
      stepWords={stepWords}
      question={question}
      answer={answer}
      onScrolled={setScrolled}
      field={name}
      onTyped={(typedName) => setWalk((was) => typed(was, typedName))}
      onContinue={onContinue}
    />
  );
  const top = (
    <View style={phone ? styles.topPhone : styles.top}>
      <Question ref={question} words={t('createOrganisation.whereTitle')} size={phone ? 28 : 26} />
      <Search
        value={walk.query}
        field={search}
        described={line}
        onQuery={(query) => setWalk((was) => ({ ...was, query }))}
        onFocused={setSearchFocused}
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
      toPick={scrollsToPick(walk.toPick, opening.toPick, { phone, readerOn })}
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
  const cancelAction = (
    <NavAction label={t('createOrganisation.cancel')} onPress={cancel} testID="createWalk.cancel" />
  );
  const behind = asking ? ('no-hide-descendants' as const) : ('auto' as const);
  const ask = asking && (
    <AskLayer
      title={t('createOrganisation.discardTitle')}
      line={t('createOrganisation.discardBody')}
      keep={{ label: t('eventEdit.keepEditing'), testID: 'createWalk.keep' }}
      confirm={{
        label: t('createOrganisation.discard'),
        removes: true,
        testID: 'createWalk.discard',
      }}
      onKeep={() => setAsking(false)}
      onConfirm={onClose}
      width={phone ? 340 : 400}
      testID="createWalk.ask"
    />
  );

  if (phone) {
    const dock = dockHolds(walk);

    return (
      <View style={StyleSheet.absoluteFill}>
        <KeyboardAvoidingView behavior="padding" style={[styles.fill, styles.screen]}>
          <View
            style={styles.fill}
            accessibilityViewIsModal
            importantForAccessibility={behind}
            testID="createWalk"
          >
            <View
              style={[
                styles.nav,
                { paddingTop: insets.top, minHeight: insets.top + tokens.sizeHit + tokens.spaceSm },
                scrolled && styles.navRuled,
              ]}
            >
              <View style={styles.navSide}>
                {step === 1 ? (
                  cancelAction
                ) : (
                  <NavAction
                    label={t('steps.back')}
                    back
                    onPress={goBack}
                    testID="createWalk.back"
                  />
                )}
              </View>
              <Progress
                step={step}
                words={stepWords}
                align="center"
                duration={240}
                reduced={reduced}
              />
              <View style={[styles.navSide, styles.navEnd]}>{step === 2 && cancelAction}</View>
            </View>
            <View style={styles.fill}>{step === 1 ? nameStep : countryList}</View>
            <View
              style={[
                styles.foot,
                { paddingBottom: keysUp ? tokens.spaceLg : insets.bottom + tokens.spaceSm },
              ]}
            >
              {step === 2 && dock === 'line' && line != null && (
                <NotAvailableLine
                  words={line}
                  announce={announce}
                  answer={answer}
                  size={14}
                  testID={LINE_ID}
                />
              )}
              {step === 2 && dock === 'box' && !(searchFocused && keysUp) && (
                <Brings walk={walk} naming={naming} />
              )}
              {continueButton}
            </View>
          </View>
        </KeyboardAvoidingView>
        {ask}
      </View>
    );
  }

  const sideways = kind === 'tabletLandscape';

  return (
    <View style={StyleSheet.absoluteFill} testID="createWalk.window">
      <Pressable
        style={[StyleSheet.absoluteFill, styles.scrim]}
        onPress={cancel}
        accessibilityRole="button"
        accessibilityLabel={t('createOrganisation.cancel')}
        importantForAccessibility={behind}
        testID="createWalk.scrim"
      />
      <KeyboardAvoidingView behavior="padding" style={styles.fill} pointerEvents="box-none">
        <View style={[styles.room, roomPadding(sideways, keysUp)]} pointerEvents="box-none">
          <View
            style={[
              styles.panel,
              { width: Math.min(PANEL, width - 2 * tokens.space3xl) },
              !(sideways && keysUp) && styles.panelTall,
              step === 2 && !searching && styles.panelList,
            ]}
            accessibilityViewIsModal
            importantForAccessibility={behind}
            testID="createWalk"
          >
            <View style={styles.panelClip}>
              <WideCard walk={walk} email={email} naming={naming} />
              <View style={styles.side}>
                <View style={styles.sideTop}>
                  <Progress
                    step={step}
                    words={stepWords}
                    align="flex-start"
                    duration={tokens.motionBase}
                    reduced={reduced}
                  />
                  {cancelAction}
                </View>
                {step === 1 ? (
                  <View style={styles.nameBox}>{nameStep}</View>
                ) : (
                  <>
                    {top}
                    <View style={[searching ? styles.shrink : styles.fill, styles.clip]}>
                      {countryList}
                    </View>
                  </>
                )}
                <View style={styles.pair}>
                  {step === 2 && (
                    <WalkButton
                      label={t('steps.back')}
                      kind="secondary"
                      reduced={reduced}
                      height={tokens.sizeHitPhonePrimary}
                      size={15}
                      full={false}
                      onPress={goBack}
                      testID="createWalk.back"
                    />
                  )}
                  {continueButton}
                </View>
              </View>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
      {ask}
    </View>
  );
}

/** The product's room for its panel: clear of the status bar, and 24 or 12 above the keys. */
function roomPadding(sideways: boolean, keysUp: boolean) {
  if (sideways) return { paddingTop: 42, paddingBottom: keysUp ? tokens.spaceLg : 32 };

  return { paddingTop: 60, paddingBottom: keysUp ? tokens.space3xl : 44 };
}

function Search({
  value,
  field,
  described,
  onQuery,
  onFocused,
}: {
  value: string;
  field: RefObject<TextInputInstance | null>;
  described: string | null;
  onQuery: (query: string) => void;
  onFocused: (focused: boolean) => void;
}) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const words = t('countryPicker.search');

  return (
    <View style={[styles.search, focused && styles.searchFocused]}>
      <Glyph name="search" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
      <TextField
        maxFontSizeMultiplier={TWICE}
        ref={field}
        value={value}
        onChangeText={onQuery}
        onFocus={() => {
          setFocused(true);
          onFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          onFocused(false);
        }}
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
      {Platform.OS !== 'ios' && value !== '' && (
        <Pressable
          onPress={() => {
            onQuery('');
            field.current?.focus();
          }}
          style={styles.clear}
          accessibilityRole="button"
          accessibilityLabel={t('switcher.clearSearch')}
          testID="createWalk.search.clear"
        >
          <View style={styles.clearDot}>
            <Glyph name="x" size={11} ink={tokens.colorInkOnDark} weight={3} />
          </View>
        </Pressable>
      )}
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
    if (searching) {
      placed.current = false;
      return undefined;
    }
    if (!toPick || placed.current || row === 0 || list === 0) return undefined;
    const index = all.findIndex((country) => country.code === walk.country);
    if (index < 0 || walk.country === device?.code) return undefined;
    const wait = setTimeout(() => {
      placed.current = true;
      const offset = offsetToPick({ header: top, heading, row, list }, index);
      listRef.current?.scrollToOffset({ offset, animated: false });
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
      style={phone ? styles.fill : styles.wideList}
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
  topPhone: { gap: tokens.spaceXl },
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
  panel: {
    flexShrink: 1,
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
  panelTall: { minHeight: 400 },
  panelList: { height: 658 },
  shrink: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  wideList: { flexGrow: 0, flexShrink: 1 },
  clip: { overflow: 'hidden' },
  nameBox: { flexGrow: 0, flexShrink: 1, overflow: 'hidden' },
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
  clear: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInkSecondary,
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
    ...weight('medium'),
  },
  noMatch: { paddingTop: tokens.spaceXxl, textAlign: 'center' },
});
