import { type Ref, type RefObject, useState } from 'react';
import {
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { HintedField } from '../HintedField.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import { TopBell } from '../TopBars.tsx';
import { Wording } from '../WholeLine.tsx';
import type { Tab, Tile, Totals } from './eventsHomeRules.ts';
import { TAB_WORDS, searchOffWords, settled, tileWords } from './eventsHomeWords.ts';
import { FilledPill, RAISED, TextAction, numbersHeld, useWidest } from './EventsParts.tsx';

const TABS = ['upcoming', 'drafts', 'past'] as const satisfies readonly Tab[];

export function TitleRow({
  summary,
  wide,
  bell,
  creates,
  speech,
  titleRef,
  newRef,
  onNew,
}: {
  summary: string | null;
  wide: boolean;
  bell: boolean;
  creates: boolean;
  speech: Speech;
  titleRef: Ref<ViewInstance>;
  newRef: Ref<ViewInstance>;
  onNew: () => void;
}) {
  const { t } = speech;
  const label = t('eventsScreen.newEvent');

  return (
    <View style={styles.titleRow}>
      <View style={styles.titles}>
        <View
          ref={titleRef}
          accessible
          accessibilityRole="header"
          accessibilityLabel={t('eventsScreen.title')}
          testID="demo.eventsHome.title"
        >
          <Words size={wide ? 30 : 28} line={1.15} weight="bold" tracking={-0.02}>
            {t('eventsScreen.title')}
          </Words>
        </View>
        {summary != null && (
          <Words
            size={14.5}
            line={1.35}
            weight="medium"
            ink={tokens.colorInkSecondary}
            figures
            accessible
            testID="demo.eventsHome.summary"
          >
            {numbersHeld(summary)}
          </Words>
        )}
      </View>
      {creates &&
        (wide ? (
          <FilledPill
            ref={newRef}
            label={label}
            glyph="plus"
            onPress={onNew}
            testID="demo.eventsHome.new"
          />
        ) : (
          <Pressable
            ref={newRef}
            onPress={onNew}
            style={({ pressed }) => [
              styles.newRound,
              jewelled('violet', 18),
              pressed && styles.pressed,
            ]}
            accessible
            accessibilityRole="button"
            accessibilityLabel={label}
            testID="demo.eventsHome.new"
          >
            <Glyph name="plus" size={20} ink={tokens.colorInkOnDark} weight={2.6} />
          </Pressable>
        ))}
      {bell && <TopBell />}
    </View>
  );
}

export function EnquiriesRow({
  speech,
  placed,
  onPress,
}: {
  speech: Speech;
  placed: Ref<ViewInstance>;
  onPress: () => void;
}) {
  const chat = useMarkSize(20);
  const chevron = useMarkSize(18);
  const label = speech.t('enquiries.wayIn');

  return (
    <Pressable
      ref={placed}
      onPress={onPress}
      style={({ pressed }) => [styles.enquiries, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="demo.eventsHome.enquiries"
    >
      <Glyph name="request" size={chat} ink={tokens.colorInkSecondary} weight={2.1} />
      <Wording size={17} weight="semibold" style={styles.grow}>
        {label}
      </Wording>
      <Glyph name="chevron" size={chevron} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

function TotalTile({
  tile,
  totals,
  on,
  speech,
  onPress,
}: {
  tile: Tile;
  totals: Totals;
  on: boolean;
  speech: Speech;
  onPress: () => void;
}) {
  const big = useStacked();
  const tick = useMarkSize(15);
  const { name, figure, line, said } = tileWords(tile, totals, speech);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        big && styles.tileWhole,
        on && styles.tileOn,
        pressed && styles.pressed,
      ]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ selected: on }}
      testID={`demo.eventsHome.tile.${tile}`}
    >
      <View style={styles.tileName}>
        <Wording
          size={13.5}
          weight="semibold"
          ink={on ? tokens.colorAccent : tokens.colorInkSecondary}
          style={styles.grow}
        >
          {name}
        </Wording>
        {on && <Glyph name="tick" size={tick} ink={tokens.colorAccent} weight={2.8} />}
      </View>
      <Words size={26} line={1.15} weight="bold" figures>
        {figure}
      </Words>
      <Wording size={13.5} line={1.45} weight="medium" ink={tokens.colorInkSecondary} figures>
        {line}
      </Wording>
    </Pressable>
  );
}

/** Who is coming to every event the organisation has on, whatever is listed under it. `scoped` says so, where the list is not all of them. */
export function GuestTotals({
  totals,
  chosen,
  scoped,
  speech,
  onTile,
}: {
  totals: Totals;
  chosen: Tile | null;
  scoped: boolean;
  speech: Speech;
  onTile: (tile: Tile) => void;
}) {
  const big = useStacked();

  return (
    <View style={styles.totals} testID="demo.eventsHome.totals">
      {scoped && (
        <Words
          size={13}
          weight="semibold"
          ink={tokens.colorInkSecondary}
          accessible
          testID="demo.eventsHome.scope"
        >
          {settled('scope', speech)}
        </Words>
      )}
      <View style={[styles.tiles, big && styles.stacked]}>
        {(['invited', 'replied'] as const).map((tile) => (
          <TotalTile
            key={tile}
            {...{ tile, totals, speech }}
            on={chosen === tile}
            onPress={() => onTile(tile)}
          />
        ))}
      </View>
    </View>
  );
}

const FIELD_EDGE = 2;

function SearchField({
  typed,
  size,
  off,
  speech,
  field,
  box,
  onTyped,
  onSearch,
  onClear,
}: {
  typed: string;
  /** Of its words, before the reader's text size. */
  size: number;
  off: boolean;
  speech: Speech;
  field: RefObject<TextInputInstance | null>;
  box: RefObject<ViewInstance | null>;
  onTyped: (typed: string) => void;
  onSearch: () => void;
  onClear: () => void;
}) {
  const { t } = speech;
  const { fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const watch = useFocusedFieldWatch(box);
  const mark = useMarkSize(18);
  const hint = t('eventsSearch.label');

  return (
    <View
      ref={box}
      {...watch}
      style={[styles.fieldRoom, off && styles.off]}
      testID="demo.eventsHome.search"
    >
      <View style={[styles.field, focused && !off && styles.fieldFocused]}>
        <Pressable
          onPress={() => field.current?.focus()}
          disabled={off}
          style={StyleSheet.absoluteFill}
          accessible={false}
          testID="demo.eventsHome.search.box"
        />
        <View pointerEvents="none">
          <Glyph name="search" size={mark} ink={tokens.colorInkSecondary} weight={2.2} />
        </View>
        <HintedField
          ref={field}
          value={typed}
          onChangeText={onTyped}
          onSubmitEditing={onSearch}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={!off}
          hint={hint}
          size={size * fontScale}
          ink={tokens.colorInkSecondary}
          autoCorrect={false}
          spellCheck={false}
          autoCapitalize="none"
          returnKeyType="search"
          allowFontScaling={false}
          style={[styles.input, { fontSize: size * fontScale }]}
          accessibilityLabel={hint}
          testID="demo.eventsHome.search.field"
        />
        {typed !== '' && !off && (
          <Pressable
            onPress={onClear}
            style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
            accessible
            accessibilityRole="button"
            accessibilityLabel={t('eventsSearch.clearSearch')}
            testID="demo.eventsHome.search.clear"
          >
            <View style={styles.clearDisc}>
              <Glyph name="x" size={12} ink={tokens.colorInkSecondary} weight={2.8} />
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const HINT = 16;
const FIELD_SIDES = 2 * tokens.spacePillEnd + tokens.spaceMd;
const FILTER_SIDES = tokens.spacePillEnd + tokens.spaceLg + 2 * tokens.spaceSm;

/** Search and the filter, which goes under the field where the field would lose its own hint. In a field that is still too narrow the hint steps down. */
export function SearchRow({
  typed,
  words,
  said,
  chosen,
  open,
  off,
  speech,
  field,
  box,
  filterRef,
  onTyped,
  onSearch,
  onClear,
  onFilter,
}: {
  typed: string;
  words: string;
  said: string;
  chosen: boolean;
  open: boolean;
  off: boolean;
  speech: Speech;
  field: RefObject<TextInputInstance | null>;
  box: RefObject<ViewInstance | null>;
  filterRef: RefObject<ViewInstance | null>;
  onTyped: (typed: string) => void;
  onSearch: () => void;
  onClear: () => void;
  onFilter: () => void;
}) {
  const big = useStacked();
  const filter = useMarkSize(18);
  const down = useMarkSize(16);
  const info = useMarkSize(16);
  const ink = chosen ? tokens.colorAccent : tokens.colorInkSecondary;
  const [row, setRow] = useState(0);
  const hint = useWidest([speech.t('eventsSearch.label')], HINT, 'regular');
  const says = useWidest([words], 15, 'semibold');
  const least = FIELD_SIDES + filter + (hint.widest ?? 0) + tokens.spaceSm;
  const under =
    says.widest != null && row > 0 && least + FILTER_SIDES + filter + down + says.widest > row;
  const room = row - FIELD_SIDES - filter;
  const size = under && hint.widest != null ? HINT * Math.min(1, room / hint.widest) : HINT;

  return (
    <View
      style={styles.searchPart}
      onLayout={({ nativeEvent }) => setRow(nativeEvent.layout.width)}
    >
      {hint.measure}
      {says.measure}
      <View style={[styles.searchRow, under && styles.searchUnder]}>
        <SearchField {...{ typed, size, off, speech, field, box, onTyped, onSearch, onClear }} />
        <Pressable
          ref={filterRef}
          onPress={onFilter}
          disabled={off}
          style={({ pressed }) => [
            styles.filter,
            under && styles.filterUnder,
            chosen && styles.filterOn,
            off ? styles.off : pressed && styles.pressed,
          ]}
          accessible
          accessibilityRole="button"
          accessibilityLabel={said}
          accessibilityState={{ expanded: open, disabled: off }}
          testID="demo.eventsHome.filter"
        >
          <Glyph name="filter" size={filter} ink={ink} weight={2.2} />
          <Words
            size={15}
            line={1.25}
            weight="semibold"
            ink={chosen ? tokens.colorAccent : tokens.colorInk}
            figures
            style={styles.shrink}
          >
            {words}
          </Words>
          <Glyph name="down" size={down} ink={ink} weight={2.2} />
        </Pressable>
      </View>
      {off && (
        <View
          style={[styles.searchOff, big && styles.fromTop]}
          accessible
          accessibilityLabel={searchOffWords()}
          testID="demo.eventsHome.searchOff"
        >
          <AtFirstLine on={big} words={14} line={1.4} mark={info}>
            <Glyph name="info" size={info} ink={tokens.colorInkSecondary} weight={2.2} />
          </AtFirstLine>
          <Words
            size={14}
            line={1.4}
            weight="medium"
            ink={tokens.colorInkSecondary}
            style={styles.shrink}
          >
            {searchOffWords()}
          </Words>
        </View>
      )}
    </View>
  );
}

const CELL_AROUND = 2 * tokens.spaceXxs;

/** The three tabs, side by side while each word is whole there, and one under another where it is not. */
export function TabsRow({
  tab,
  counts,
  speech,
  onTab,
}: {
  tab: Tab;
  counts: Record<Tab, number>;
  speech: Speech;
  onTab: (tab: Tab) => void;
}) {
  const [cell, setCell] = useState(0);
  const names = TABS.map((one) => speech.t(TAB_WORDS[one]));
  const { widest, measure } = useWidest(names, 15, 'semibold');
  const under = cell > 0 && widest != null && widest + CELL_AROUND > cell;

  return (
    <View
      onLayout={({ nativeEvent: { layout } }) =>
        setCell((layout.width - 2 * tokens.spaceXxs - 2 * tokens.spaceHair) / TABS.length)
      }
    >
      {measure}
      <View
        style={[styles.tabs, under && styles.tabsUnder]}
        accessibilityRole="tablist"
        testID="demo.eventsHome.tabs"
      >
        {TABS.map((one, index) => {
          const on = one === tab;

          return (
            <Pressable
              key={one}
              onPress={() => onTab(one)}
              style={({ pressed }) => [
                styles.tab,
                under && styles.tabUnder,
                on && styles.tabOn,
                pressed && !on && styles.pressed,
              ]}
              hitSlop={{ top: tokens.spaceHair, bottom: tokens.spaceHair }}
              accessible
              accessibilityRole="tab"
              accessibilityLabel={`${names[index]}, ${counts[one]}`}
              accessibilityState={{ selected: on }}
              testID={`demo.eventsHome.tab.${one}`}
            >
              <Words
                size={15}
                line={1.2}
                weight="semibold"
                ink={on ? tokens.colorInk : tokens.colorInkSecondary}
              >
                {names[index]}
              </Words>
              <Words
                size={14}
                line={1.2}
                weight="semibold"
                ink={on ? tokens.colorAccent : tokens.colorInkSecondary}
                figures
              >
                {String(counts[one])}
              </Words>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** What a tile, a search or a filter shows, with the way back to the whole list at its end. */
export function ShownHead({
  words,
  action,
  onPress,
  ref,
  testID,
}: {
  words: string | null;
  action: string | null;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const big = useStacked();

  return (
    <View style={[styles.shown, big && words != null && styles.shownStacked]}>
      {words == null ? (
        <View style={styles.grow} />
      ) : (
        <Words
          size={14.5}
          line={1.35}
          weight="semibold"
          ink={tokens.colorInkSecondary}
          figures
          accessible
          style={big ? null : styles.grow}
          testID={`${testID}.words`}
        >
          {numbersHeld(words)}
        </Words>
      )}
      {action != null && (
        <TextAction
          {...(ref != null && { ref })}
          label={action}
          onPress={onPress}
          testID={testID}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  off: { opacity: 0.45 },
  stacked: { flexDirection: 'column' },
  fromTop: { alignItems: 'flex-start' },
  titleRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  titles: { flex: 1, minWidth: 0, gap: 1 },
  newRound: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  enquiries: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    boxShadow: RAISED,
  },
  totals: { gap: tokens.spaceSm },
  tiles: { flexDirection: 'row', gap: tokens.spaceLg },
  tile: {
    flex: 1,
    minWidth: 0,
    gap: 1,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    boxShadow: RAISED,
  },
  tileWhole: { flex: 0 },
  tileOn: { backgroundColor: tokens.colorAccentTint, boxShadow: 'none' },
  tileName: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  searchPart: { gap: tokens.spaceSm },
  searchRow: { flexDirection: 'row', gap: tokens.spaceSm },
  searchUnder: { flexDirection: 'column' },
  fieldRoom: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  field: {
    flexGrow: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spacePillEnd - FIELD_EDGE,
    borderWidth: FIELD_EDGE,
    borderColor: tokens.colorCard,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  fieldFocused: { borderColor: tokens.colorAccent },
  input: {
    minHeight: tokens.sizeHit,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderWidth: 0,
    color: tokens.colorInk,
    backgroundColor: 'transparent',
  },
  clear: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -tokens.spaceMd,
  },
  clearDisc: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
  },
  filterUnder: { alignSelf: 'flex-start' },
  filter: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: tokens.spaceLg,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  filterOn: { backgroundColor: tokens.colorAccentTint },
  searchOff: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  tabs: {
    minHeight: 48,
    flexDirection: 'row',
    gap: tokens.spaceHair,
    padding: tokens.spaceXxs,
    borderRadius: 16,
    backgroundColor: BOARD.colorTrackStrip,
  },
  tabsUnder: { flexDirection: 'column' },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'center',
    columnGap: tokens.spaceXs,
    paddingVertical: tokens.spaceXxs,
    borderRadius: 12,
  },
  tabUnder: {
    flex: 0,
    minHeight: tokens.sizeHit,
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spaceLg,
  },
  tabOn: { backgroundColor: tokens.colorCard, boxShadow: BOARD.shadowChosen },
  shown: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  shownStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
});
