import type { RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Sheet } from '../../components/Sheet.tsx';
import { change, guestState } from './guestAppStore.ts';
import { Button, Quiet, sheetBody, Words } from './Parts.tsx';
import { SoirelyMark } from './SoirelyMark.tsx';

/** Stands in for the phone's own passkey sheet, which a demo cannot raise. */
export function PasskeyAsk({
  open,
  opener,
  why,
  onDone,
  onFailed,
  onClose,
}: {
  open: boolean;
  opener: RefObject<ViewInstance | null>;
  why: string;
  onDone: () => void;
  onFailed: () => void;
  onClose: () => void;
}) {
  const check = () => {
    onClose();
    const fails = guestState().failNext === 'passkey';
    if (fails) change((held) => ({ ...held, failNext: null }));
    (fails ? onFailed : onDone)();
  };

  return (
    <Sheet open={open} opener={opener} onClose={onClose} scrimLabel="Cancel">
      <View style={[sheetBody, styles.sheet]}>
        <SoirelyMark size={48} />
        <Words size={22} weight="bold" line={1.25} centred heading>
          Use your passkey for Soirely Guest?
        </Words>
        <Quiet centred>{why}</Quiet>
        <View style={styles.buttons}>
          <Button label="Continue" onPress={check} testID="guest-app.passkey-continue" />
          <Button label="Cancel" kind="text" onPress={onClose} />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { alignItems: 'center' },
  buttons: { alignSelf: 'stretch', gap: 6 },
});
