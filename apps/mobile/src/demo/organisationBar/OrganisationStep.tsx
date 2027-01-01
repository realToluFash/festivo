import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { DemoScreen } from '../DemoScreen.tsx';
import { OrganisationBar } from './OrganisationBar.tsx';
import { footInPage } from './organisationBarRules.ts';

/** A screen of the organisation step: its foot docked, or after the fields in the page where large text would leave the fields no room over it. */
export function OrganisationStep({
  short = false,
  foot,
  children,
}: {
  short?: boolean;
  foot?: ReactNode;
  children: ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const inPage = footInPage(fontScale);

  return (
    <DemoScreen nav={<OrganisationBar short={short} />} foot={inPage ? undefined : foot}>
      {children}
      {inPage && foot != null && <View style={styles.foot}>{foot}</View>}
    </DemoScreen>
  );
}

const styles = StyleSheet.create({
  foot: { marginTop: tokens.space3xl, gap: tokens.spaceXs },
});
