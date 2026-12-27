import { type RefObject, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { tokens } from '../../theme/tokens.ts';
import { FieldBox } from '../coverEditor/CoverEditorKit.tsx';
import { Dots, Words } from '../overviewStages/StageMarks.tsx';
import { BOARD, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { AllergyChip, Avatar, LOOK, ReplyMark, StatusWord } from './GuestListParts.tsx';
import {
  type Capabilities,
  type Guest,
  companionName,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import { STANDING, WORDS, figure } from './guestListWords.ts';

const SECONDARY = tokens.colorInkSecondary;

/** A plain page standing in for the guest's own: who they are, their reply, their chips and their companions. */
export function GuestStandIn({
  guest,
  marked,
  caps,
  pane,
  side,
  foot,
  onClose,
  onElse,
}: {
  guest: Guest;
  marked: string | null;
  caps: Capabilities;
  /** Beside the list on an iPad on its side, where Close and Actions stand over the page. */
  pane: boolean;
  side: number;
  foot: number;
  onClose: () => void;
  onElse: (what: string) => void;
}) {
  const allergies = caps.readsNeeds ? guest.allergies : [];
  const held = standingOf(guest) === 'held';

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
        <View style={styles.paneBar}>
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
            const standing = standingOf(guest);
            const allergic = caps.readsNeeds && companion.allergies.length > 0;

            return (
              <View key={companion.id}>
                {at > 0 && <View style={styles.rule} />}
                <View
                  style={[styles.line, on && styles.marked]}
                  accessible
                  accessibilityLabel={`${name}. ${STANDING[standing]}.${allergic ? ` ${companion.allergies.join(', ')}.` : ''}${held ? ` ${WORDS.heldLine}` : ''}`}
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
                        {companion.allergies.map((allergy) => (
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

/** A stand-in for New message, as Prepare reminder opens it: the audience chosen, nothing written, and no way to send. */
export function MessageStandIn({
  open,
  count,
  opener,
  onClose,
}: {
  open: boolean;
  count: number;
  opener: RefObject<ViewInstance | null>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) {
      setTitle('');
      setMessage('');
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      opener={opener as RefObject<ScreenReaderTarget | null>}
      testID="demo.guestList.message"
    >
      <View style={styles.sheet}>
        <Words size={22} line={1.2} weight="bold" accessible accessibilityRole="header">
          {WORDS.newMessage}
        </Words>
        <View style={styles.field}>
          <Words size={14} weight="semibold" ink={SECONDARY}>
            {WORDS.to}
          </Words>
          <View
            style={styles.audience}
            accessible
            accessibilityLabel={`${WORDS.hasntReplied}, ${figure(count)}`}
            accessibilityState={{ selected: true }}
            testID="demo.guestList.message.audience"
          >
            <Glyph name="tick" size={16} ink={tokens.colorAccent} weight={2.6} />
            <Words size={15} line={1.25} weight="semibold" ink={tokens.colorAccent} figures>
              {`${WORDS.hasntReplied} · ${figure(count)}`}
            </Words>
          </View>
        </View>
        <FieldBox>
          <View style={styles.field}>
            <Words size={14} weight="semibold" ink={SECONDARY}>
              {WORDS.messageTitle}
            </Words>
            <TextField
              value={title}
              onChangeText={setTitle}
              style={styles.input}
              accessibilityLabel={WORDS.messageTitle}
              testID="demo.guestList.message.title"
            />
          </View>
        </FieldBox>
        <FieldBox>
          <View style={styles.field}>
            <Words size={14} weight="semibold" ink={SECONDARY}>
              {WORDS.message}
            </Words>
            <TextField
              value={message}
              onChangeText={setMessage}
              multiline
              style={[styles.input, styles.inputTall]}
              accessibilityLabel={WORDS.message}
              testID="demo.guestList.message.body"
            />
          </View>
        </FieldBox>
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.sheetClose, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={WORDS.close}
          testID="demo.guestList.message.close"
        >
          <Words size={16} line={1.25} weight="semibold">
            {WORDS.close}
          </Words>
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  page: { paddingTop: tokens.spaceXxs, gap: tokens.spaceXl },
  pagePane: { paddingTop: tokens.spaceSm },
  paneBar: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceSm },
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
  sheet: { gap: tokens.spaceXl, padding: tokens.spaceXxl },
  field: { gap: tokens.spaceXs },
  audience: {
    alignSelf: 'flex-start',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 18,
    backgroundColor: tokens.colorAccentTint,
  },
  input: {
    minHeight: 48,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spacePillEnd,
    borderWidth: 1.5,
    borderColor: LOOK.fieldBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    fontSize: 17,
    color: tokens.colorInk,
  },
  inputTall: { minHeight: 112, textAlignVertical: 'top' },
  sheetClose: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: tokens.colorNeutralFill,
  },
});
