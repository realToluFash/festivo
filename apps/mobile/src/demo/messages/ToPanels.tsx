import { type ReactNode, type Ref, type RefObject } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AlertLine } from '../../components/AlertLine.tsx';
import { SearchField } from '../../components/EventsSearch.tsx';
import { Field, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { DeliveryMark } from '../../components/MessageMarks.tsx';
import { CheckMark } from '../../components/SecurityTwoFactor.tsx';
import { ReadOut, useReadOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { SheetScrollView } from '../../components/Sheet.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { W } from './MessagesWords.ts';
import { type Pickable, flagWord, matching, nameCount, pickableLabel } from './ToAudience.ts';
import { pickables } from './ToSample.ts';
import { CHW, TW, filled } from './ToWords.ts';

/** Delete's bin, drawn here rather than added to the app's glyphs. */
export function BinMark({ ink }: { ink: string }) {
  return (
    <Svg width={17} height={17} viewBox="0 0 20 20" fill="none" aria-hidden>
      <Path
        d="M3.5 5.5h13M8 5.5V3.8h4v1.7M5.2 5.5l.8 11h8l.8-11M8.4 8.6v5M11.6 8.6v5"
        stroke={ink}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CloseTo({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={TW.closeTo}
      testID="messages.to.close"
    >
      <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
    </Pressable>
  );
}

export function PanelHead({
  title,
  onBack,
  onClose,
  titleRef,
}: {
  title: string;
  onBack?: () => void;
  onClose: () => void;
  titleRef?: Ref<ViewInstance> | undefined;
}) {
  return (
    <View style={styles.head}>
      {onBack != null && (
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={CHW.back}
          testID="messages.to.back"
        >
          <Glyph name="back" size={18} ink={tokens.colorInk} weight={2.4} />
        </Pressable>
      )}
      <View ref={titleRef} style={styles.grow} accessible accessibilityRole="header">
        <Text size={22} weight="bold" style={styles.title}>
          {title}
        </Text>
      </View>
      <CloseTo onPress={onClose} />
    </View>
  );
}

export function InlineToast({ words }: { words: string }) {
  return (
    <ReadOut words={words} style={styles.toast} testID="messages.to.toast">
      <Glyph name="tick" size={16} ink={tokens.colorInkOnDark} weight={2.6} />
      <Text size={14.5} weight="semibold" style={[styles.grow, styles.onDark]}>
        {words}
      </Text>
    </ReadOut>
  );
}

export function OfflineLine({ words }: { words: string }) {
  return (
    <View style={styles.offline} accessibilityRole="text" testID="messages.to.offline">
      <Glyph name="wifiOff" size={16} ink={tokens.colorInk} weight={2.2} />
      <Text size={14} weight="semibold">
        {words}
      </Text>
    </View>
  );
}

/** A list that had not loaded when the connection went, in its own place: what did not load, what to do, and Try again, which turns while it tries (sc-31556, #148975). */
export function NotLoaded({
  title,
  trying,
  refFor,
  onRetry,
  testID,
}: {
  title: string;
  trying: boolean;
  refFor: (key: string) => (node: ViewInstance | null) => void;
  onRetry: () => void;
  testID: string;
}) {
  useReadOut(trying ? null : `${title} ${TW.checkConnection}`);

  return (
    <View style={styles.notLoaded} testID={testID}>
      <View style={styles.notLoadedWords} accessible>
        <Text size={16} weight="semibold">
          {title}
        </Text>
        <Text size={15} weight="medium" style={styles.secondary}>
          {TW.checkConnection}
        </Text>
      </View>
      <TextAction
        ref={refFor('retry')}
        label={W.tryAgain}
        checking={trying ? TW.loading : null}
        onPress={onRetry}
        testID={`${testID}.retry`}
      />
    </View>
  );
}

export function NoGuestsMatch({ onClear, testID }: { onClear: () => void; testID: string }) {
  return (
    <View style={styles.none}>
      <Text size={16} weight="semibold">
        {CHW.noMatch}
      </Text>
      <TextAction
        label={CHW.clear}
        accessibilityLabel={CHW.clearSearch}
        onPress={onClear}
        testID={testID}
      />
    </View>
  );
}

function FlagLine({ guest }: { guest: Pickable }) {
  if (guest.flag == null) return null;

  return (
    <View style={styles.flag}>
      <DeliveryMark mark={guest.flag === 'noAddress' ? 'none' : 'notsent'} side={14} />
      <Text size={13.5} weight="medium" style={styles.secondary}>
        {flagWord(guest.flag)}
      </Text>
    </View>
  );
}

/** Choose guests (sc-3942 on the app): A to Z with a box each, Find a guest, why email can't reach some, and the chosen count over Done. A FlatList, so an event of hundreds of guests renders only the rows on screen while Find a guest filters on each key. */
export function ChooseBody({
  typed,
  chosen,
  addresses,
  phone,
  findRef,
  refFor,
  onTyped,
  onToggle,
}: {
  typed: string;
  chosen: readonly string[];
  addresses: boolean;
  phone: boolean;
  findRef: RefObject<TextInputInstance | null>;
  refFor: (key: string) => (node: ViewInstance | null) => void;
  onTyped: (typed: string) => void;
  onToggle: (id: string) => void;
}) {
  const shown = matching(typed, addresses);
  const total = pickables().length;

  return (
    <FlatList
      data={shown}
      keyExtractor={(guest) => guest.id}
      extraData={chosen}
      keyboardShouldPersistTaps="handled"
      style={phone ? styles.shrink : styles.fill}
      contentContainerStyle={styles.listPad}
      {...(phone ? { renderScrollComponent: (props) => <SheetScrollView {...props} /> } : {})}
      ListHeaderComponent={
        <View style={styles.chooseTop}>
          <SearchField
            ref={findRef}
            typed={typed}
            off={false}
            width={null}
            onTyped={onTyped}
            onSearch={() => undefined}
            onClear={() => onTyped('')}
            label={CHW.find}
            testID="messages.choose.find"
          />
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.figures]}>
            {typed.trim() === ''
              ? filled(TW.guestsOther, { count: total })
              : filled(CHW.shown, { shown: shown.length, total })}
          </Text>
        </View>
      }
      ListEmptyComponent={
        <NoGuestsMatch onClear={() => onTyped('')} testID="messages.choose.clear" />
      }
      renderItem={({ item }) => (
        <ChooseRow
          guest={item}
          on={chosen.includes(item.id)}
          {...{ addresses, refFor, onToggle }}
        />
      )}
    />
  );
}

function ChooseRow({
  guest,
  on,
  addresses,
  refFor,
  onToggle,
}: {
  guest: Pickable;
  on: boolean;
  addresses: boolean;
  refFor: (key: string) => (node: ViewInstance | null) => void;
  onToggle: (id: string) => void;
}) {
  return (
    <Pressable
      ref={refFor(`guest:${guest.id}`)}
      onPress={() => onToggle(guest.id)}
      style={({ pressed }) => [styles.pick, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={pickableLabel(guest, addresses)}
      testID={`messages.choose.${guest.id}`}
    >
      <View style={styles.boxAt}>
        <CheckMark on={on} />
      </View>
      <View style={styles.grow}>
        <Text size={16} weight="semibold">
          {guest.name}
        </Text>
        {addresses && guest.email != null && (
          <Text size={13.5} weight="medium" style={styles.secondary}>
            {guest.email}
          </Text>
        )}
        <FlagLine guest={guest} />
      </View>
    </Pressable>
  );
}

export function ChooseFoot({
  count,
  doneRef,
  onDone,
}: {
  count: number;
  doneRef?: Ref<ViewInstance> | undefined;
  onDone: () => void;
}) {
  return (
    <View style={styles.foot}>
      <ReadOut words={filled(CHW.chosen, { count })} style={styles.chosen}>
        <Text size={15} weight="semibold" style={styles.figures} testID="messages.choose.count">
          {filled(CHW.chosen, { count })}
        </Text>
      </ReadOut>
      <Pill
        label={CHW.done}
        full={false}
        onPress={onDone}
        ref={doneRef}
        testID="messages.choose.done"
      />
    </View>
  );
}

export function ChooseFrame({
  head,
  body,
  foot,
  phone,
  height,
}: {
  head: ReactNode;
  body: ReactNode;
  foot: ReactNode;
  phone: boolean;
  height: number | null;
}) {
  return (
    <View
      style={phone ? styles.choosePhone : [styles.choosePop, height == null ? null : { height }]}
    >
      {head}
      {body}
      {foot}
    </View>
  );
}

/** Save this audience and Rename: one field, its count against 60, and the hint; checked before anything is sent. */
export function NameBody({
  label,
  name,
  wrong,
  about,
  hint,
  act,
  fieldRef,
  onName,
  onSave,
  onCancel,
}: {
  label: string;
  name: string;
  wrong: string | null;
  about: string | null;
  hint: boolean;
  act: string;
  fieldRef: RefObject<TextInputInstance | null>;
  onName: (name: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <View style={styles.name}>
      {about != null && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {about}
        </Text>
      )}
      <Field
        label={label}
        error={wrong}
        help={hint ? [nameCount(name), TW.nameHint] : nameCount(name)}
      >
        <TextField
          ref={fieldRef}
          wrong={wrong != null}
          value={name}
          onChangeText={onName}
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={onSave}
          accessibilityLabel={label}
          testID="messages.to.name"
        />
      </Field>
      <View style={styles.acts}>
        <Pill label={act} onPress={onSave} testID="messages.to.saveName" />
        <TextAction label={TW.cancel} onPress={onCancel} testID="messages.to.cancelName" />
      </View>
    </View>
  );
}

/** Delete…'s question, in place under the row: Delete saved audience over Keep it, Keep it taking focus. */
export function DeleteAsk({
  name,
  refused,
  keepRef,
  onKeep,
  onDelete,
}: {
  name: string;
  refused: string | null;
  keepRef: Ref<ViewInstance>;
  onKeep: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={styles.ask} accessibilityRole="alert" testID="messages.to.deleteAsk">
      <Text size={16} weight="bold">
        {filled(TW.deleteAsk, { name })}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line14]}>
        {TW.deleteLine}
      </Text>
      {refused != null && <AlertLine text={refused} />}
      <Pressable
        onPress={onDelete}
        style={({ pressed }) => [styles.danger, pressed && styles.pressed]}
        accessibilityRole="button"
        testID="messages.to.delete"
      >
        <BinMark ink={tokens.colorBroken} />
        <Text size={16} weight="semibold" style={styles.broken}>
          {TW.deleteAudience}
        </Text>
      </Pressable>
      <TextAction ref={keepRef} label={TW.keepIt} onPress={onKeep} testID="messages.to.keep" />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  notLoaded: { gap: tokens.spaceXs, paddingVertical: tokens.spaceXs },
  notLoadedWords: { gap: tokens.spaceXxs },
  broken: { color: tokens.colorBroken },
  onDark: { color: tokens.colorInkOnDark, lineHeight: 14.5 * 1.4 },
  figures: { fontVariant: ['tabular-nums'] },
  line14: { lineHeight: 14 * 1.45 },
  title: { letterSpacing: 22 * -0.015, lineHeight: 22 * 1.2 },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 16,
    backgroundColor: tokens.colorInk,
  },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spaceSm,
    minHeight: 36,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 18,
    backgroundColor: tokens.colorInset,
  },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  chooseTop: { gap: tokens.spaceSm, paddingBottom: tokens.spaceSm },
  none: { gap: tokens.spaceXs, paddingVertical: tokens.spaceLg },
  pick: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
  },
  boxAt: { paddingTop: 1 },
  foot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    rowGap: tokens.spaceSm,
    columnGap: tokens.spaceLg,
    paddingTop: tokens.spaceMd,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.colorBorder,
  },
  chosen: { flexShrink: 1 },
  listPad: { paddingBottom: tokens.spaceSm },
  choosePhone: { flexShrink: 1, gap: tokens.spaceMd },
  choosePop: { gap: tokens.spaceMd },
  name: { gap: tokens.spaceLg },
  acts: { gap: tokens.spaceXs },
  ask: {
    gap: tokens.spaceSm,
    marginTop: tokens.spaceXs,
    padding: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorInset,
  },
  danger: {
    minHeight: tokens.sizeHitPhoneHero,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    borderRadius: tokens.sizeHitPhoneHero / 2,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
