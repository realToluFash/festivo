import { router } from 'expo-router';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { backToEvents } from '../kit/eventTop.ts';
import { type LayoutKind } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { BellRow } from './BellButton.tsx';
import { NameOrBack } from './SettingsParts.tsx';
import { type TextHandle } from './Text.tsx';
import { BodyTitle } from './Title.tsx';
import { PANE_TITLE } from './topTitle.ts';

/** On a tablet, a page pushed inside the event draws its Back as a pill above its title, as the demos' night, Run view and All dates do (sc-129079). */
export function PushedBack({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return <NameOrBack place={null} plain={label} onPress={onPress} testID={testID} />;
}

/** Upright, the frame's ‹ Events above the area pills, as on the event's own areas (sc-129079). */
export function useEventsUp() {
  const { t } = useTranslation();
  const events = t('eventsScreen.title');

  return {
    label: events,
    orBack: { place: events, plain: t('frame.back') },
    onPress: () => backToEvents(router),
  };
}

/** The pushed page's title, the bell ending its row on its side, and the lines under it; on a phone inset to Back's left edge. */
export function PushedTitle({
  kind,
  title,
  titleRef,
  beside = null,
  children = null,
}: {
  kind: LayoutKind;
  title: string;
  titleRef: RefObject<TextHandle | null>;
  /** At the end of the title's row, before the bell, as All dates' Refreshing… on a tablet. */
  beside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.top, kind === 'phone' && styles.topPhone]}>
      <BellRow>
        <View style={styles.titleRow}>
          <View style={styles.fill}>
            <BodyTitle size={PANE_TITLE} accessibilityRole="header" ref={titleRef}>
              {title}
            </BodyTitle>
          </View>
          {beside}
        </View>
      </BellRow>
      {children}
    </View>
  );
}

export function pushedBody(kind: LayoutKind): ViewStyle {
  return PUSHED_BODY[kind];
}

const styles = StyleSheet.create({
  top: { gap: tokens.spaceSm },
  topPhone: { paddingHorizontal: tokens.spaceSm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  fill: { flex: 1, minWidth: 0 },
});

const PUSHED_BODY = StyleSheet.create({
  phone: {
    gap: tokens.spaceLg,
    paddingTop: 0,
    paddingHorizontal: tokens.spaceLg,
    paddingBottom: tokens.spaceLg,
  },
  tabletPortrait: {
    gap: tokens.spaceLg,
    paddingTop: 0,
    paddingHorizontal: tokens.space5xl,
    paddingBottom: tokens.space3xl,
  },
  tabletLandscape: {
    gap: tokens.spaceLg,
    paddingTop: 0,
    paddingHorizontal: tokens.space3xl,
    paddingBottom: tokens.space3xl,
  },
});
