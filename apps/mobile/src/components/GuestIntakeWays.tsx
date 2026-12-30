import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { tokens } from '../theme/tokens.ts';
import { Amber, AmberLine } from './Amber.tsx';
import { Glyph } from './Glyph.tsx';
import { PasteButton } from './PasteReply.tsx';
import { Text } from './Text.tsx';

export function FromContactsButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.contactButton, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name="users" size={19} ink={tokens.colorAccentText} weight={2.1} />
      <Text size={16} weight="semibold" accessible={false} style={styles.contactLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

export function GuestIntakeStart({
  contacts,
  paste,
}: {
  contacts: { refused: boolean; onPress: () => void } | null;
  paste: { onText: (text: string) => void; nothing: boolean };
}) {
  const { t } = useTranslation();

  return (
    <>
      <View style={styles.tight}>
        <GuestIntakeWays
          contacts={
            contacts == null ? null : (
              <FromContactsButton
                label={t('fromContacts.button')}
                onPress={contacts.onPress}
                testID="guest.form.fromContacts"
              />
            )
          }
          label={t('pastedGuests.button')}
          onText={paste.onText}
          notice={paste.nothing ? t('pastedGuests.nothing') : null}
          testID="guests.add.pasteList"
        />
        {contacts != null && (
          <Text size={14} weight="medium" style={styles.notice}>
            {t('fromContacts.line')}
          </Text>
        )}
      </View>
      {contacts?.refused && (
        <Amber title={null} testID="guest.form.refusedContacts">
          <AmberLine text={t('fromContacts.refused')} ink />
        </Amber>
      )}
      <View
        style={styles.rule}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.ruleLine} />
        <Text size={13} weight="semibold" accessible={false} style={styles.secondary}>
          {t('fromContacts.orType')}
        </Text>
        <View style={styles.ruleLine} />
      </View>
    </>
  );
}

export function GuestIntakeWays({
  contacts,
  label,
  onText,
  notice,
  testID,
}: {
  contacts: ReactNode;
  label: string;
  onText: (text: string) => void;
  notice: string | null;
  testID: string;
}) {
  const { fontScale } = useWindowDimensions();

  return (
    <>
      <View style={styles.ways}>
        {contacts != null && <View style={styles.contacts}>{contacts}</View>}
        <View style={[styles.paste, { flexBasis: 176 * fontScale }]}>
          <PasteButton label={label} onText={onText} testID={testID} grows />
        </View>
      </View>
      {notice != null && (
        <Text size={14} weight="medium" style={styles.notice} testID="guests.add.pasteNothing">
          {notice}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  tight: { gap: 6 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  contactButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
  },
  contactLabel: { color: tokens.colorAccentText, flexShrink: 1 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ruleLine: { flex: 1, height: 1, backgroundColor: tokens.colorBorder },
  ways: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceMd,
    rowGap: tokens.spaceSm,
  },
  contacts: { flexGrow: 1, flexBasis: 160, minWidth: 0 },
  paste: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  notice: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.45 },
});
