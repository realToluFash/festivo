import type { RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Sheet } from '../../components/Sheet.tsx';
import { Text } from '../../components/Text.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { tokens } from '../../theme/tokens.ts';
import type { GoogleAccount } from './googleChooser.ts';

/** A stand-in for Google's own chooser on Android: Google draws it over the app, so nothing in it is Soirely's to design. */
export function GoogleChooser({
  open,
  accounts,
  opener,
  onChoose,
  onAdd,
  onClose,
}: {
  open: boolean;
  accounts: readonly GoogleAccount[];
  opener: RefObject<ScreenReaderTarget | null>;
  onChoose: (account: GoogleAccount) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrimLabel="Close"
      opener={opener}
      headingTakesFocus
      testID="demo.googleChooser"
    >
      <View style={styles.body}>
        <Text size={tokens.typeSmall.size} style={styles.secondary}>
          Stand-in: Android draws this, not Soirely
        </Text>
        <Text
          size={tokens.typeTitleDialog.size}
          weight="bold"
          accessibilityRole="header"
          style={styles.ink}
        >
          {accounts.length === 0 ? 'Sign in with Google' : 'Choose an account'}
        </Text>
        <Text size={tokens.typeBodyPhone.size} style={styles.secondary}>
          to continue to Soirely
        </Text>
        <View style={styles.rows}>
          {accounts.map((account) => (
            <Pressable
              key={account.email}
              style={styles.row}
              onPress={() => onChoose(account)}
              accessibilityRole="button"
              accessibilityLabel={`${account.name}, ${account.email}`}
              testID={`demo.googleAccount.${account.email}`}
            >
              <View style={styles.initial}>
                <Text size={tokens.typeButton.size} weight="semibold" style={styles.onInitial}>
                  {account.name.charAt(0)}
                </Text>
              </View>
              <View style={styles.words}>
                <Text size={tokens.typeButton.size} weight="semibold" style={styles.ink}>
                  {account.name}
                </Text>
                <Text size={tokens.typeSmall.size} style={styles.secondary}>
                  {account.email}
                </Text>
              </View>
            </Pressable>
          ))}
          <Pressable
            style={styles.row}
            onPress={onAdd}
            accessibilityRole="button"
            testID="demo.googleAdd"
          >
            <View style={[styles.initial, styles.add]}>
              <Text size={tokens.typeButton.size} weight="semibold" style={styles.ink}>
                +
              </Text>
            </View>
            <Text size={tokens.typeButton.size} weight="semibold" style={styles.ink}>
              {accounts.length === 0 ? 'Add account' : 'Add another account'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  onInitial: { color: tokens.colorInkOnDark },
  body: {
    paddingHorizontal: tokens.space3xl,
    paddingTop: tokens.space3xl,
    paddingBottom: tokens.spaceXl,
    gap: tokens.spaceXxs,
  },
  rows: { marginTop: tokens.spaceLg },
  row: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  initial: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccent,
  },
  add: { backgroundColor: tokens.colorAccentTint },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
});
