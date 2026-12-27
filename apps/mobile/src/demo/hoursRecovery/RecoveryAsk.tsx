import { useEffect, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { holdKeysUnderLayer } from '../../components/keyboardWatch.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { Title } from '../../components/Title.tsx';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { SheetButton, SheetWords } from './RecoveryControls.tsx';
import { LOOK } from './recoveryLook.ts';

export interface RecoveryAskProps {
  title: string;
  line: string;
  keep: { label: string; testID: string };
  confirm: { label: string; testID: string };
  onKeep: () => void;
  onConfirm: () => void;
}

/** AskLayer's question, keys and focus, with the way back as the filled button on top. */
export function RecoveryAsk({ title, line, keep, confirm, onKeep, onConfirm }: RecoveryAskProps) {
  const insets = useSafeAreaInsets();
  const large = useAccessibilitySizes();
  const heading = useRef<TextHandle>(null);
  const kept = useRef(false);
  const stay = () => {
    kept.current = true;
    onKeep();
  };

  useEffect(() => {
    const giveKeysBack = holdKeysUnderLayer();

    return () => {
      const field = giveKeysBack(kept.current);
      if (field != null) setTimeout(() => moveScreenReaderFocus(field), SETTLED_MS);
    };
  }, []);

  useEffect(() => {
    const focus = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);

    return () => clearTimeout(focus);
  }, []);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.scrim,
        {
          paddingTop: insets.top + tokens.spaceLg,
          paddingBottom: Math.max(insets.bottom, tokens.spaceXxl),
        },
      ]}
    >
      <View
        style={[styles.dialog, !large && styles.dialogWidth]}
        accessibilityViewIsModal
        onAccessibilityEscape={stay}
        testID="recovery.ask"
      >
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.inside}
          bounces={false}
          // Android drops TalkBack hover events inside a disabled scroll view (sc-199322).
          scrollEnabled={large || Platform.OS === 'android'}
          keyboardShouldPersistTaps="handled"
        >
          <Title ref={heading} size={20} line={1.25} accessibilityRole="header">
            {title}
          </Title>
          <SheetWords size={tokens.typeBodyPhone.size} muted wholeLines={1.45}>
            {line}
          </SheetWords>
          <View style={styles.actions}>
            <SheetButton label={keep.label} onPress={stay} testID={keep.testID} />
            <SheetButton second label={confirm.label} onPress={onConfirm} testID={confirm.testID} />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXxl,
    backgroundColor: tokens.scrimSheet,
  },
  dialog: {
    width: '100%',
    flexShrink: 1,
    overflow: 'hidden',
    borderRadius: LOOK.radiusAsk,
    backgroundColor: tokens.colorCard,
  },
  dialogWidth: { maxWidth: LOOK.askWidth },
  body: { flexGrow: 0, flexShrink: 1 },
  inside: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceXxl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceXl,
  },
  actions: { gap: tokens.spaceSm, paddingTop: tokens.spaceSm },
});
