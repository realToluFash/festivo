import { useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { SecondaryButton } from './Buttons.tsx';
import { CardTitle } from './MenuPicksParts.tsx';
import { SETTLED_MS, ScreenScroll } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { bringIntoView, useRowClear } from './SummaryOpen.tsx';
import type { TextHandle } from './Text.tsx';
import type { WriteToThem } from './useWriteToThem.ts';

/** Back from New message, focus lands on Write to them, or on the heading once the button has gone (sc-216604, WCAG 2.2 SC 2.4.3). */
export function WhoHasntHead({
  write,
  returned,
  onReturned,
}: {
  write: WriteToThem;
  returned: boolean;
  onReturned: () => void;
}) {
  const { t } = useTranslation();
  const scroll = useContext(ScreenScroll);
  const clear = useRowClear();
  const row = useRef<ViewInstance>(null);
  const head = useRef<TextHandle>(null);
  const button = useRef<ViewInstance>(null);
  const { nobody } = write;
  const back = returned && write.known;

  useEffect(() => {
    if (!back && nobody === 0) return;
    const wait = setTimeout(() => {
      bringIntoView(row.current, scroll?.ref.current ?? null, clear, false);
      moveScreenReaderFocus(button.current ?? head.current);
      if (back) onReturned();
    }, SETTLED_MS);

    return () => clearTimeout(wait);
  }, [back, nobody, scroll, clear, onReturned]);

  return (
    <View ref={row} style={styles.row}>
      <CardTitle words={t('menuPicks.whoHasnt')} ref={head} />
      {write.offered && (
        <SecondaryButton
          label={t('guestList.writeToThem')}
          onPress={write.press}
          ref={button}
          testID="menu.writeToThem"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceSm,
  },
});
