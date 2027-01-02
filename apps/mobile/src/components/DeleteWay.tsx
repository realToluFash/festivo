import type { RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import { TextAction } from './SummaryRows.tsx';

/** For somebody signed in with only a phone number: quieter than Sign out, and under a rule away from it (sc-206806). */
export function DeleteWay({
  checking = false,
  onOpen,
  opener,
}: {
  checking?: boolean;
  onOpen: () => void;
  opener: RefObject<ViewInstance | null> | null;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.way}>
      <TextAction
        ref={opener ?? undefined}
        label={t('deleteAccount.wayIn')}
        plain
        checking={checking ? t('deleteAccount.loading') : null}
        onPress={onOpen}
        testID="delete.way"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  way: {
    alignSelf: 'stretch',
    marginTop: tokens.spaceMd,
    paddingTop: tokens.spaceSm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.colorInsetBorder,
  },
});
