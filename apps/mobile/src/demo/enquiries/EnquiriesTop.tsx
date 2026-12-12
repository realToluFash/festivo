import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { type LayoutKind } from '../../layout/classify.ts';
import { TitleCap } from '../../components/Text.tsx';
import { Title, useTitleCap } from '../../components/Title.tsx';
import { PAGE_TITLE, pageTitle } from '../../components/topTitle.ts';
import { TopPrimary, type TopPrimaryProps, usePrimaryLabel } from '../../components/TopPrimary.tsx';
import { tokens } from '../../theme/tokens.ts';

/** Enquiries is a page opened from Events, so its top is a page's as the product's `ScreenTop` draws it: the back over the title at 30, the back no larger than the title (sc-42749, sc-67471). */
export function EnquiriesTop({
  kind,
  title,
  back,
  bell,
  primary,
  under,
}: {
  kind: LayoutKind;
  title: string;
  back: ReactNode;
  bell: ReactNode;
  primary: TopPrimaryProps;
  under?: ReactNode;
}) {
  const { cap, onDrawn } = useTitleCap(`${kind}|${title}`, PAGE_TITLE);
  const label = usePrimaryLabel({
    title,
    size: PAGE_TITLE,
    style: pageTitle,
    label: primary.label,
    gap: tokens.spaceMd,
    labelled: kind !== 'phone',
  });
  const capped = (node: ReactNode) => <TitleCap.Provider value={cap}>{node}</TitleCap.Provider>;
  const titleRow = (
    <View style={styles.pageRow}>
      <View style={styles.fill} onLayout={label.onSlot}>
        {label.measure}
        <Title size={PAGE_TITLE} accessibilityRole="header" style={pageTitle} onDrawn={onDrawn}>
          {title}
        </Title>
      </View>
      <TopPrimary {...primary} wide={label.wide} />
      {kind === 'tabletLandscape' && bell}
    </View>
  );

  return (
    <View>
      {kind === 'phone' && (
        <View style={styles.backRow}>
          <View style={styles.fill}>{capped(back)}</View>
          {bell}
        </View>
      )}
      {kind === 'tabletPortrait' && capped(back)}
      {titleRow}
      {capped(under)}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  pageRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd, paddingTop: 14 },
});
