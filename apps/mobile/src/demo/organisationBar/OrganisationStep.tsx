import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { DemoScreen } from '../DemoScreen.tsx';
import { OrganisationBar } from './OrganisationBar.tsx';
import { scrollsWhole } from './organisationBarRules.ts';

/** A screen of the organisation step: its bar and its foot docked, or both in the page where large text would leave the fields no room between them. */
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
  const inPage = scrollsWhole(fontScale);
  const bar = <OrganisationBar short={short} />;

  return (
    <DemoScreen nav={inPage ? undefined : bar} foot={inPage ? undefined : foot} waiting={waiting}>
      {inPage && bar}
      {children}
      {inPage && foot != null && <View style={styles.foot}>{foot}</View>}
    </DemoScreen>
  );
}

const styles = StyleSheet.create({
  foot: { marginTop: tokens.space3xl, gap: tokens.spaceXs },
});
