import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TitleCap } from '../../components/Text.tsx';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { DemoScreen, useInSheet } from '../DemoScreen.tsx';
import { OrganisationBar } from './OrganisationBar.tsx';
import { pageTail, scrollsWhole, stepCap } from './organisationBarRules.ts';

/** A screen of the organisation step: its bar and its foot docked, or both in the page, its words capped, where large text would leave the fields no room between them. */
export function OrganisationStep({
  short = false,
  waiting = false,
  foot,
  children,
}: {
  short?: boolean;
  waiting?: boolean;
  foot?: ReactNode;
  children: ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const inSheet = useInSheet();
  const inPage = scrollsWhole(fontScale);
  const bar = <OrganisationBar short={short} />;

  return (
    <TitleCap.Provider value={stepCap(fontScale)}>
      <DemoScreen nav={inPage ? undefined : bar} foot={inPage ? undefined : foot} waiting={waiting}>
        {inPage && bar}
        {children}
        {inPage && foot != null && <View style={styles.foot}>{foot}</View>}
        {inPage && <View style={{ height: pageTail(insets.bottom, inSheet) }} />}
      </DemoScreen>
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({
  foot: { marginTop: tokens.space3xl, gap: tokens.spaceXs },
});
