import type { PickableGuest } from '@soirely/api-client';
import { AUDIENCE_NAME_MAXIMUM, groupNameLength, matching } from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { flagWords, pickableLabel } from '../../kit/whoWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { AlertLine } from '../AlertLine.tsx';
import { SearchField } from '../EventsSearch.tsx';
import { Field, TextField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { DeliveryMark } from '../MessageMarks.tsx';
import { ReadOut, useReadOut } from '../ReadOut.tsx';
import { CheckMark } from '../SecurityTwoFactor.tsx';
import { Pill } from '../SettingsParts.tsx';
import { SheetScrollView } from '../Sheet.tsx';
import { TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';

/** Delete's bin, as the demo draws it. */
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
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('eventMessages.closeTo')}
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
}: {
  title: string;
  onBack?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.head}>
      {onBack != null && (
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('eventMessages.backToTo')}
          testID="messages.to.back"
        >
          <Glyph name="back" size={18} ink={tokens.colorInk} weight={2.4} />
        </Pressable>
      )}
      <View style={styles.grow} accessible accessibilityRole="header">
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

/** A list To could not read, in its own place: what did not load, what to do, and Try again, which turns while it tries (sc-31556, #148975). */
export function NotLoaded({
  title,
  trying,
  retryRef,
  onRetry,
  testID,
}: {
  title: string;
  trying: boolean;
  retryRef: Ref<ViewInstance>;
  onRetry: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const check = t('eventMessages.checkConnection');
  useReadOut(trying ? null : `${title} ${check}`);

  return (
    <View style={styles.notLoaded} testID={testID}>
      <View style={styles.notLoadedWords} accessible>
        <Text size={16} weight="semibold">
          {title}
        </Text>
        <Text size={15} weight="medium" style={styles.secondary}>
          {check}
        </Text>
      </View>
      <TextAction
        ref={retryRef}
        label={t('eventMessages.tryAgain')}
        checking={trying ? t('pending.loading') : null}
        onPress={onRetry}
        testID={`${testID}.retry`}
      />
    </View>
  );
}

function FlagLine({ guest }: { guest: PickableGuest }) {
  const { t } = useTranslation();

  if (guest.flag == null) return null;

  return (
    <View style={styles.flag}>
      <DeliveryMark mark={guest.flag === 'no_address' ? 'none' : 'notsent'} side={14} />
      <Text size={13.5} weight="medium" style={styles.secondary}>
        {flagWords(guest.flag, t)}
      </Text>
    </View>
  );
}

/** Choose guests (sc-3942 on the app): A to Z with a box each, Find a guest, why email can't reach some, and the chosen count over Done. A FlatList, so an event of hundreds of guests renders only the rows on screen while Find a guest filters on each key. */
export function ChooseBody({
  guests,
  typed,
  chosen,
  addresses,
  phone,
  findRef,
  onTyped,
  onToggle,
}: {
  guests: readonly PickableGuest[] | null;
  typed: string;
  chosen: readonly string[];
  addresses: boolean;
  phone: boolean;
  findRef: RefObject<TextInputInstance | null>;
  onTyped: (typed: string) => void;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();
  const all = guests ?? [];
  const shown = matching(all, typed, addresses);
  const total = all.length;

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
            label={t('eventMessages.find')}
            testID="messages.choose.find"
          />
          {guests != null && (
            <Text size={13.5} weight="medium" style={[styles.secondary, styles.figures]}>
              {typed.trim() === ''
                ? t('eventMessages.guests', { count: total })
                : t('eventMessages.shown', { shown: shown.length, total })}
            </Text>
          )}
        </View>
      }
      ListEmptyComponent={
        guests == null ? (
          <Text size={15} weight="medium" style={[styles.secondary, styles.none]}>
            {t('eventMessages.loadingGuests')}
          </Text>
        ) : (
          <NoGuestsMatch onClear={() => onTyped('')} testID="messages.choose.clear" />
        )
      }
      renderItem={({ item }) => (
        <ChooseRow
          guest={item}
          on={chosen.includes(item.id)}
          addresses={addresses}
          onToggle={onToggle}
        />
      )}
    />
  );
}

function ChooseRow({
  guest,
  on,
  addresses,
  onToggle,
}: {
  guest: PickableGuest;
  on: boolean;
  addresses: boolean;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={() => onToggle(guest.id)}
      style={({ pressed }) => [styles.pick, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={pickableLabel(guest, addresses, t)}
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

export function ChooseFoot({ count, onDone }: { count: number; onDone: () => void }) {
  const { t } = useTranslation();
  const words = t('eventMessages.chosen', { count });

  return (
    <View style={styles.foot}>
      <ReadOut words={words} style={styles.chosen}>
        <Text size={15} weight="semibold" style={styles.figures} testID="messages.choose.count">
          {words}
        </Text>
      </ReadOut>
      <Pill
        label={t('eventMessages.done')}
        full={false}
        onPress={onDone}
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
  errorAttempt,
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
  errorAttempt?: unknown;
  about: string | null;
  hint: boolean;
  act: string;
  fieldRef: RefObject<TextInputInstance | null>;
  onName: (name: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const count = t('eventMessages.nameCount', {
    count: groupNameLength(name),
    most: AUDIENCE_NAME_MAXIMUM,
  });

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
        errorAttempt={errorAttempt}
        help={hint ? [count, t('eventMessages.nameHint')] : count}
      >
        <TextField
          ref={fieldRef}
          autoFocus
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
        <TextAction
          label={t('eventMessages.cancel')}
          onPress={onCancel}
          testID="messages.to.cancelName"
        />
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
  const { t } = useTranslation();

  return (
    <View style={styles.ask} accessibilityRole="alert" testID="messages.to.deleteAsk">
      <Text size={16} weight="bold">
        {t('eventMessages.deleteAsk', { name })}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line14]}>
        {t('eventMessages.deleteLine')}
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
          {t('eventMessages.deleteAudience')}
        </Text>
      </Pressable>
      <TextAction
        ref={keepRef}
        label={t('eventMessages.keepIt')}
        onPress={onKeep}
        testID="messages.to.keep"
      />
    </View>
  );
}

export function NoGuestsMatch({ onClear, testID }: { onClear: () => void; testID: string }) {
  const { t } = useTranslation();

  return (
    <View style={styles.none}>
      <Text size={16} weight="semibold">
        {t('eventMessages.noMatch')}
      </Text>
      <TextAction
        label={t('eventMessages.clear')}
        accessibilityLabel={t('eventMessages.clearSearch')}
        onPress={onClear}
        testID={testID}
      />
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
