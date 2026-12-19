import { type ReactNode, type RefObject, useMemo, useRef } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Back } from '../../components/SettingsParts.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { PageToast, type PageToastProps } from '../../components/Summary.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { Title, useTitleCap } from '../../components/Title.tsx';
import { PHONE_TAB_BAR, TabBarFade } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PAGE_TITLE, PANE_TITLE, pageTitle, paneTitle } from '../../components/topTitle.ts';
import { Bell, Landscape, OrgPill, PortraitTop, SettingsTabBar } from './Frame.tsx';
import { useWayBackToNone } from '../../components/wayBackToNone.ts';
import { BandSlot, useBandHold } from '../../components/OfflineScrollHold.tsx';
import { ReachBand, useReach } from '../bandHolds/Reach.tsx';
import { roomForTop } from '../bandHolds/bandHold.ts';

/** A section page in B, summary first: back and the bell on top, the title, then the card and the lists. Back draws no larger than the title (sc-67471). */
export function SummaryPage({
  title,
  back,
  column,
  scrollRef,
  onScroll,
  toast,
  band,
  children,
}: {
  title?: string;
  back?: { label?: string; onPress: () => void } | null;
  column?: ReactNode;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  toast?: PageToastProps | null | undefined;
  /** The offline band, under the top and across the page, as the product's AppFrame places it. */
  band?: ReactNode;
  children: ReactNode;
}) {
  const shell = useShell();
  const insets = useSafeAreaInsets();
  const backTo = back === undefined ? { onPress: shell.toSettings } : back;
  const bar = useWayBackToNone() == null ? PHONE_TAB_BAR : 0;
  const titled = shell.layout === 'landscape' ? PANE_TITLE : PAGE_TITLE;
  const drawn = useTitleCap(`${titled}|${title ?? ''}`, titled);
  const cap = title == null ? null : drawn.cap;
  const onDrawn = drawn.onDrawn;
  // With the demo's connection on, the band's slot stays mounted and the page holds still as the band comes and goes (sc-188919).
  const reach = useReach();
  const fallback = useRef<ScrollViewInstance>(null);
  const scroll = scrollRef ?? fallback;
  const banded = band != null || reach?.band != null;
  const phone = shell.layout === 'phone';
  const at = useRef(0);
  // Upright, Back and the bell lead the page; where holding would cover them, the page starts below the band (decided 19 Dec).
  const topAt = shell.layout === 'landscape' ? -1 : phone ? tokens.spaceXxs : tokens.spaceXl;
  const roomy = useRoomForTop(scroll, at, topAt);
  const hold = useBandHold(roomy, false, banded);
  const slot =
    reach == null ? band : <BandSlot onLayout={hold.onBand}>{band ?? <ReachBand />}</BandSlot>;
  const viewportFloor = reach != null && { minHeight: hold.viewportFloor };
  const scrolled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    at.current = event.nativeEvent.contentOffset.y;
    hold.onScroll(event);
    onScroll?.(event);
  };

  if (shell.layout === 'landscape')
    return (
      <Landscape column={column ?? shell.listColumn} band={slot}>
        <ScrollView
          ref={scroll}
          onLayout={reach == null ? undefined : hold.onViewport}
          onScroll={scrolled}
          scrollEventThrottle={64}
          style={styles.grow}
          contentContainerStyle={[styles.pane, viewportFloor]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {title != null && (
            <PageTitle text={title} size={PANE_TITLE} look={paneTitle} onDrawn={onDrawn} />
          )}
          <TitleCap.Provider value={cap}>{children}</TitleCap.Provider>
        </ScrollView>
        {toast != null && <PageToast {...toast} bottom={tokens.spaceLg} />}
      </Landscape>
    );

  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);

  return (
    <View style={styles.page}>
      {!phone && <PortraitTop />}
      {phone && banded && <View style={{ height: insets.top }} />}
      {slot}
      <ScrollView
        ref={scroll}
        onLayout={reach == null ? undefined : hold.onViewport}
        onScroll={scrolled}
        scrollEventThrottle={64}
        style={styles.grow}
        contentContainerStyle={[
          phone
            ? {
                paddingTop: (banded ? 0 : insets.top) + tokens.spaceXxs,
                paddingHorizontal: tokens.spaceXxl,
                paddingBottom: foot + bar + tokens.space6xl * 2,
              }
            : {
                paddingTop: tokens.spaceXl,
                paddingHorizontal: tokens.space5xl,
                paddingBottom: insets.bottom + tokens.space6xl * 2,
              },
          viewportFloor,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.top}>
          {backTo != null && (
            <TitleCap.Provider value={cap}>
              <Back {...backTo} />
            </TitleCap.Provider>
          )}
          {phone && backTo == null && <OrgPill />}
          <View style={styles.grow} />
          {phone && <Bell tell={shell.tell} />}
        </View>
        {title == null ? (
          <View style={styles.untitled} />
        ) : (
          <PageTitle text={title} size={PAGE_TITLE} look={pageTitle} onDrawn={onDrawn} />
        )}
        <TitleCap.Provider value={cap}>
          <View style={styles.blocks}>{children}</View>
        </TitleCap.Provider>
      </ScrollView>
      {phone && (
        <>
          <View style={[styles.statusStrip, { height: insets.top }]} pointerEvents="none" />
          {bar > 0 && <TabBarFade />}
          <SettingsTabBar bottom={foot} />
        </>
      )}
      {toast != null && (
        <PageToast
          {...toast}
          bottom={phone ? foot + bar + tokens.spaceLg : Math.max(insets.bottom, tokens.spaceLg)}
        />
      )}
    </View>
  );
}

/** The page's scroll as the band's hold sees it: each move passes through `roomForTop`, from where the page last was. */
function useRoomForTop(
  scroll: RefObject<ScrollViewInstance | null>,
  at: RefObject<number>,
  topAt: number,
): RefObject<ScrollViewInstance | null> {
  return useMemo(
    () => ({
      get current() {
        const view = scroll.current;
        if (view == null) return null;

        return new Proxy(view, {
          get(target, key, receiver) {
            if (key !== 'scrollTo') return Reflect.get(target, key, receiver);

            return (to: { x?: number; y?: number; animated?: boolean }) => {
              const y = roomForTop(at.current, to.y ?? 0, topAt);
              at.current = y;
              target.scrollTo({ ...to, y });
            };
          },
        });
      },
    }),
    [scroll, at, topAt],
  );
}

function PageTitle({
  text,
  size,
  look,
  onDrawn,
}: {
  text: string;
  size: number;
  look: { letterSpacing: number };
  onDrawn: (size: number) => void;
}) {
  return (
    <Title size={size} accessibilityRole="header" style={[styles.title, look]} onDrawn={onDrawn}>
      {text}
    </Title>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: tokens.colorCard },
  statusStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: tokens.colorCard,
  },
  pane: { paddingTop: 26, paddingHorizontal: 30, paddingBottom: tokens.space6xl * 2, gap: 18 },
  top: { flexDirection: 'row', alignItems: 'center' },
  title: { paddingTop: 14, paddingBottom: tokens.spaceXl },
  untitled: { height: tokens.spaceXl },
  blocks: { gap: 18 },
});
