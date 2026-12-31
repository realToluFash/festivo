import type { RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Sheet } from '../kit/Sheet.tsx';
import { change, guestState } from '../state/store.ts';
import { Button, Quiet, sheetBody, Words } from '../look/Parts.tsx';
import { SoirelyMark } from '../look/SoirelyMark.tsx';

/** Stands in for the phone's own passkey sheet, which a demo cannot raise. */
export function PasskeyAsk({
  open,
  opener,
  making = false,
  why = 'Your phone will ask for your face, fingerprint or passcode.',
  onDone,
  onFailed,
  onClose,
  onCancel,
}: {
  open: boolean;
  opener: RefObject<ViewInstance | null>;
  making?: boolean;
  why?: string;
  onDone: () => void;
  onFailed: () => void;
  onClose: () => void;
  onCancel?: () => void;
}) {
  const cancel = () => {
    onClose();
    onCancel?.();
  };
  const check = () => {
    onClose();
    const fails = guestState().failNext === 'passkey';
    if (fails) change((held) => ({ ...held, failNext: null }));
    (fails ? onFailed : onDone)();
  };

  return (
    <Sheet open={open} opener={opener} onClose={cancel} scrimLabel="Cancel">
      <View style={[sheetBody, styles.sheet]}>
        <SoirelyMark size={48} />
        <Words size={22} weight="bold" line={1.25} centred heading>
          {making ? 'Create a passkey for Soirely Guest?' : 'Use your passkey for Soirely Guest?'}
        </Words>
        <Quiet centred>{why}</Quiet>
        <View style={styles.buttons}>
          <Button label="Continue" onPress={check} testID="guest.passkey-continue" />
          <Button label="Cancel" kind="text" onPress={cancel} />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { alignItems: 'center' },
  buttons: { alignSelf: 'stretch', gap: 6 },
});
