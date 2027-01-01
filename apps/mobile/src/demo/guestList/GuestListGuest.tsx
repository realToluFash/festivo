import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Dots, Words } from '../overviewStages/StageMarks.tsx';
import { BOARD, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { AllergyChip, Avatar, LOOK, ReplyMark, StatusWord, ToGuests } from './GuestListParts.tsx';
import { type Capabilities, type Guest, standingOf, stateOf } from './guestListRules.ts';
import { useListWords } from './GuestListSpeech.tsx';

const SECONDARY = tokens.colorInkSecondary;

/** A plain page standing in for the guest's own: who they are, their reply, their chips and their companions. */
export function GuestStandIn({
  guest,
  marked,
  caps,
  pane,
  alone,
  side,
  foot,
  onClose,
  onElse,
}: {
  guest: Guest;
  marked: string | null;
  caps: Capabilities;
  /** On an iPad on its side, where Close and Actions stand over the page. */
  pane: boolean;
  /** With the page's whole width, so Guests stands in place of Close. */
  alone: boolean;
  side: number;
  foot: number;
  onClose: () => void;
  onElse: (what: string) => void;
}) {
  const { WORDS, companionName, STANDING, allergyWords } = useListWords();
  const allergies = caps.readsNeeds ? allergyWords(guest.allergies) : [];

  return (
    <ScrollView
      style={styles.grow}
      contentContainerStyle={[
        styles.page,
        pane && styles.pagePane,
        { paddingHorizontal: side, paddingBottom: foot },
      ]}
      showsVerticalScrollIndicator={false}
      testID="demo.guestList.page"
    >
      {pane && (
        <View style={[styles.paneBar, alone && styles.paneBarAlone]}>
          {alone ? (
            <ToGuests onPress={onClose} />
          ) : (
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={WORDS.close}
              testID="demo.guestList.page.close"
            >
              <Words size={15} line={1.25} weight="semibold" ink={tokens.colorAccent}>
                {WORDS.close}
              </Words>
            </Pressable>
          )}
          <Pressable
            onPress={() => onElse(WORDS.actions)}
            style={({ pressed }) => [styles.actions, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={WORDS.actions}
            testID="demo.guestList.page.actions"
          >
            <Dots size={18} />
            <Words size={15} line={1.25} weight="semibold">
              {WORDS.actions}
            </Words>
          </Pressable>
        </View>
      )}
      <View style={styles.who}>
        <Avatar name={guest.name} size={pane ? 64 : 56} />
        <View style={styles.grow}>
          <Words
            size={pane ? 28 : 24}
            line={1.2}
            weight="bold"
            tracking={-0.02}
            accessible
            accessibilityRole="header"
            testID="demo.guestList.page.name"
          >
            {guest.name}
          </Words>
          <StatusWord standing={stateOf(guest)} size={17} />
        </View>
      </View>
      {(allergies.length > 0 || guest.group != null) && (
        <View style={styles.chips}>
          {allergies.map((allergy) => (
            <AllergyChip key={allergy} word={allergy} large />
          ))}
          {guest.group != null && (
            <View style={styles.group}>
              <Words size={14} line={1.25} weight="semibold" ink={SECONDARY}>
                {guest.group}
              </Words>
            </View>
          )}
        </View>
      )}
      {guest.companions.length > 0 && (
        <View style={styles.card} testID="demo.guestList.page.companions">
          <View style={styles.cardHead}>
            <View style={styles.tile}>
              <Glyph name="users" size={16} ink={tokens.colorInkOnDark} weight={2.2} />
            </View>
            <Words size={17} weight="bold" accessible accessibilityRole="header">
              {WORDS.companions}
            </Words>
          </View>
          {guest.companions.map((companion, at) => {
            const on = marked === companion.id;
            const name = companionName(guest, companion);
            const standing = standingOf(guest, companion);
            const held = standing === 'held';
            const allergic = caps.readsNeeds && companion.allergies.length > 0;

            return (
              <View key={companion.id}>
                {at > 0 && <View style={styles.rule} />}
                <View
                  style={[styles.line, on && styles.marked]}
                  accessible
                  accessibilityLabel={`${name}. ${STANDING[standing]}.${allergic ? ` ${allergyWords(companion.allergies).join(', ')}.` : ''}${held ? ` ${WORDS.heldLine}` : ''}`}
                  accessibilityState={{ selected: on }}
                  testID={`demo.guestList.page.companion.${companion.id}`}
                >
                  <ReplyMark standing={standing} size={22} />
                  <View style={styles.grow}>
                    <Words size={17} weight={on ? 'semibold' : 'regular'}>
                      {name}
                    </Words>
                    {allergic && (
                      <View style={styles.lineChips}>
                        {allergyWords(companion.allergies).map((allergy) => (
                          <AllergyChip key={allergy} word={allergy} />
                        ))}
                      </View>
                    )}
                    {held && (
                      <Words size={13} line={1.35} ink={SECONDARY}>
                        {WORDS.heldLine}
                      </Words>
                    )}
                  </View>
                  <Words size={17} ink={SECONDARY}>
                    {STANDING[standing]}
                  </Words>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  page: { paddingTop: tokens.spaceXxs, gap: tokens.spaceXl },
  pagePane: { paddingTop: tokens.spaceSm },
  paneBar: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceSm },
  paneBarAlone: { justifyContent: 'space-between' },
  close: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
  actions: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  group: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  card: {
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
    overflow: 'hidden',
    paddingBottom: tokens.spaceXs,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceSm,
  },
  tile: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    ...tileFill(BOARD.colorGuests),
  },
  rule: { height: 1, marginHorizontal: tokens.spaceXl, backgroundColor: BOARD.colorHairline },
  line: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
  },
  lineChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 2 },
  marked: { backgroundColor: LOOK.selected, boxShadow: `inset 3px 0 0 ${tokens.colorAccent}` },
});
