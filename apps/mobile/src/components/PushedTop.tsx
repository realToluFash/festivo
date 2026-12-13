import type { ReactNode, RefObject } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { type LayoutKind } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { BellRow } from './BellButton.tsx';
import { NameOrBack } from './SettingsParts.tsx';
import { type TextHandle } from './Text.tsx';
import { BodyTitle } from './Title.tsx';
import { PANE_TITLE } from './topTitle.ts';
import { EdgeSwipeBack } from './useEdgeSwipeBack.ts';
import { useLeaveEvent } from './useLeaveEvent.ts';

/** On a tablet, a page pushed inside the event draws its Back as a pill above its title, as the demos' night, Run view and All dates do (sc-129079). Upright, iOS's swipe from the left edge is the frame's ‹, `swipe` (sc-23777). */
export function PushedBack({
  label,
  onPress,
  swipe,
  testID,
}: {
  label: string;
  onPress: () => void;
  swipe: (() => void) | null;
  testID: string;
}) {
  return (
    <>
      <EdgeSwipeBack active={swipe != null} onBack={() => swipe?.()} />
      <NameOrBack place={null} plain={label} onPress={onPress} testID={testID} />
    </>
  );
}

/** Upright, the frame's ‹ above the area pills is the event's own: the screen behind the event, by name, and back to it (sc-129079). */
export function useEventUp(eventId: string) {
  const { back, onPress } = useLeaveEvent(eventId);

  return { ...back, onPress };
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
