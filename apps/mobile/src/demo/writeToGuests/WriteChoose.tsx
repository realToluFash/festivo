import { useRef, useState } from 'react';
import {
  FlatList,
  type FlatListInstance,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { heardOnly } from '../../components/heardOnly.ts';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { breakableEmail } from '../../kit/addressBreaks.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { FieldHint } from '../FieldHint.tsx';
import { Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { Between, ErrorLine, LinkButton, TickBox } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { guestCount } from './writeLines.ts';
import { type Person, found, toggled, withPages } from './writeRules.ts';

const INK2 = tokens.colorInkSecondary;

/** Choose guests: everybody with a page, by name, and a tick that a search hides but keeps. */
export function ChooseGuests({
  people,
  chosen,
  typed,
  wrong,
  onTyped,
  onChosen,
}: {
  people: readonly Person[];
  chosen: readonly string[];
  typed: string;
  /** Done was pressed with nobody ticked. */
  wrong: boolean;
  onTyped: (typed: string) => void;
  onChosen: (ids: readonly string[]) => void;
}) {
  const { t } = useSpeech();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const stacked = useStacked();
  /** On its side at larger text the counts take the last of the room over the keys, where the names found go. */
  const cramped = useKeysUp() && stacked && layout === 'landscape';
  const { bottom } = useSafeAreaInsets();
  const all = withPages(people);
  const rows = found(all, typed);
  const side = phone ? 20 : 12;
  const list = useRef<FlatListInstance>(null);
  const search = (next: string) => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    onTyped(next);
  };
  const shown =
    rows.length === all.length
      ? guestCount(t, all.length)
      : t('eventMessages.shown', { shown: rows.length, total: all.length });
  const ticked = t('eventMessages.chosen', { count: chosen.length });

  return (
    <View style={phone ? styles.fill : styles.hugs}>
      <View style={[styles.top, { paddingHorizontal: side }]}>
        <Search typed={typed} onTyped={search} />
        {cramped ? (
          <View
            style={[styles.countsSaid, { left: side, right: side }]}
            {...heardOnly()}
            accessibilityRole="text"
            accessibilityLabel={`${shown}, ${ticked}`}
            testID="demo.write.choose.said"
          />
        ) : (
          <View style={[styles.counts, stacked && styles.countsStacked]}>
            <Words
              size={14}
              line={1.35}
              ink={INK2}
              figures
              accessible
              testID="demo.write.choose.shown"
            >
              {shown}
            </Words>
            <Words
              size={14}
              line={1.35}
              weight="semibold"
              figures
              accessible
              testID="demo.write.choose.count"
            >
              {ticked}
            </Words>
          </View>
        )}
        {wrong && (
          <ErrorLine words={t('eventMessages.chooseOne')} testID="demo.write.choose.error" />
        )}
      </View>
      <FlatList
        removeClippedSubviews={false}
        ref={list}
        data={rows}
        keyExtractor={(person) => person.id}
        extraData={chosen}
        style={phone ? styles.shrink : styles.hugs}
        contentContainerStyle={{ paddingHorizontal: side, paddingBottom: phone ? bottom + 12 : 12 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={14}
        renderItem={({ item, index }) => (
          <GuestRow
            person={item}
            on={chosen.includes(item.id)}
            first={index === 0}
            last={index === rows.length - 1}
            onPress={() => onChosen(toggled(chosen, item.id))}
          />
        )}
        ListEmptyComponent={
          <View style={styles.none}>
            <Words size={16} line={1.35} weight="semibold" accessible>
              {t('eventMessages.noMatch')}
            </Words>
            <LinkButton
              label={t('eventMessages.clear')}
              spoken={t('eventMessages.clearSearch')}
              onPress={() => search('')}
              testID="demo.write.choose.none.clear"
            />
          </View>
        }
        testID="demo.write.choose.list"
      />
    </View>
  );
}

function GuestRow({
  person,
  on,
  first,
  last,
  onPress,
}: {
  person: Person;
  on: boolean;
  first: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const { t } = useSpeech();
  const email = person.email ?? t('eventMessages.noEmail');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.guest,
        first && styles.first,
        last && styles.last,
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${person.name}, ${email}`}
      testID={`demo.write.choose.${person.id}`}
    >
      {!first && <Between inset={50} />}
      <View style={styles.guestLine}>
        <TickBox on={on} />
        <View style={styles.grow}>
          <Words size={17} line={1.3} weight={on ? 'semibold' : 'medium'}>
            {person.name}
          </Words>
          <Words size={13} line={1.4} ink={INK2}>
            {breakableEmail(email)}
          </Words>
        </View>
      </View>
    </Pressable>
  );
}

function Search({ typed, onTyped }: { typed: string; onTyped: (typed: string) => void }) {
  const { t } = useSpeech();
  const box = useRef<ViewInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const watch = useFocusedFieldWatch(box);
  const size = 17 * Math.min(useTextScale(), 1.6);

  return (
    <View
      ref={box}
      {...watch}
      style={[styles.search, focused && styles.searchFocused]}
      accessibilityRole="search"
    >
      <Glyph name="search" size={20} ink={INK2} weight={2.2} />
      <View style={styles.grow}>
        {typed === '' && <FieldHint size={size} ink={INK2} words={t('eventMessages.find')} />}
        <TextField
          ref={field}
          value={typed}
          onChangeText={onTyped}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          allowFontScaling={false}
          style={[styles.searchField, { fontSize: size }]}
          accessibilityLabel={t('eventMessages.find')}
          testID="demo.write.choose.search"
        />
      </View>
      {typed !== '' && (
        <Pressable
          onPress={() => {
            onTyped('');
            field.current?.focus();
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('eventMessages.clearSearch')}
          testID="demo.write.choose.clear"
        >
          <Glyph name="x" size={14} ink={INK2} weight={2.6} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  shrink: { flex: 1 },
  hugs: { flexShrink: 1, flexGrow: 0, minHeight: 0 },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  top: { gap: 9, paddingTop: 9, paddingBottom: 11 },
  counts: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4 },
  countsStacked: { flexDirection: 'column', gap: 2 },
  /** The gap under the search, where a screen reader still finds the counts. */
  countsSaid: { position: 'absolute', bottom: 0, height: 11 },
  search: {
    flexShrink: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  searchFocused: { borderColor: tokens.colorAccent },
  searchField: {
    minHeight: 45,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  clear: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: LOOK.soft,
  },
  guest: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  guestLine: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
    paddingHorizontal: 16,
  },
  none: { gap: 4, paddingVertical: 16, paddingHorizontal: 4 },
});
