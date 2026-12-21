import { type ReactNode, type RefObject, useMemo, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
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
import {
  BandSlot,
  BandTopControls,
  HoldsTopControls,
  OfflineAnchoredRows,
  OfflineBandOverlay,
  useBandHold,
  useOfflineRowsAnchor,
  useOfflineScrollInset,
} from '../../components/OfflineScrollHold.tsx';
import { anchorsUnderBand } from '../bandHolds/bandHold.ts';
import { ReachBand, useReach } from '../bandHolds/Reach.tsx';

/** A section page in B, summary first: back and the bell on top, the title, then the card and the lists. Back draws no larger than the title (sc-67471). */
export function SummaryPage({
  title,
  back,
  column,
  scrollRef,
  onScroll,
  toast,
  band,
  anchorsBand = false,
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
  /** Holds the page under the band as the product's page does on an Android phone (sc-188919). */
  anchorsBand?: boolean;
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
  const landscape = shell.layout === 'landscape';
  const hold = useBandHold(scroll, false, banded);
  const anchored = reach != null && anchorsUnderBand(Platform.OS, shell.layout, anchorsBand);
  const scrollInset = useOfflineScrollInset(anchored && banded);
  const inset = scrollInset.inset;
  const [controlsEnd, setControlsEnd] = useState<number | null>(null);
  const anchor = useOfflineRowsAnchor(anchored ? inset : 0, controlsEnd);
  const anchoredControls = useMemo(() => ({ scroll, setControlsEnd, inset }), [scroll, inset]);
  // Unbanded on a phone, the top inset under the status strip is padding, not page.
  const underStrip = phone && !banded ? insets.top : 0;
  const slot =
    reach == null ? band : <BandSlot onLayout={hold.onBand}>{band ?? <ReachBand />}</BandSlot>;
  const viewportFloor = reach != null && { minHeight: hold.viewportFloor };
  const scrolled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    hold.onScroll(event);
    onScroll?.(event);
  };

  if (landscape)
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
  const phonePadding = {
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: foot + bar + tokens.space6xl * 2,
  };
  const page = (topInset: number, controls: typeof hold.topControls | null) => (
    <>
      <HoldsTopControls value={controls}>
        <BandTopControls style={styles.top} topInset={topInset}>
          {backTo != null && (
            <TitleCap.Provider value={cap}>
              <Back {...backTo} />
            </TitleCap.Provider>
          )}
          {phone && backTo == null && <OrgPill />}
          <View style={styles.grow} />
          {phone && <Bell tell={shell.tell} />}
        </BandTopControls>
      </HoldsTopControls>
      {title == null ? (
        <View style={styles.untitled} />
      ) : (
        <PageTitle text={title} size={PAGE_TITLE} look={pageTitle} onDrawn={onDrawn} />
      )}
      <TitleCap.Provider value={cap}>
        <View style={styles.blocks}>{children}</View>
      </TitleCap.Provider>
    </>
  );
  // The product's Android phone page: the band lies over it, a spacer as tall as the band leads it, and the scroll view keeps the rows where they were.
  const anchoredScroll = (
    <View style={styles.grow}>
      <ScrollView
        ref={scroll}
        onScroll={(event) => {
          anchor.onScroll(event);
          onScroll?.(event);
        }}
        onScrollBeginDrag={anchor.onScrollBeginDrag}
        onContentSizeChange={anchor.onContentSizeChange}
        maintainVisibleContentPosition={anchor.maintainVisibleContentPosition}
        scrollEventThrottle={16}
        style={styles.grow}
        contentContainerStyle={anchor.minHeight != null && { minHeight: anchor.minHeight }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View collapsable={false} style={{ height: inset }} />
        <OfflineAnchoredRows inset={inset} onLayout={anchor.onRowsLayout}>
          <View style={[phonePadding, { paddingTop: tokens.spaceXxs }]}>
            {page(0, anchoredControls)}
          </View>
        </OfflineAnchoredRows>
      </ScrollView>
      <OfflineBandOverlay {...scrollInset}>{band ?? <ReachBand />}</OfflineBandOverlay>
    </View>
  );

  return (
    <View style={styles.page}>
      {!phone && <PortraitTop />}
      {phone && (banded || anchored) && <View style={{ height: insets.top }} />}
      {anchored ? (
        anchoredScroll
      ) : (
        <>
          {slot}
          <ScrollView
            ref={scroll}
            onLayout={reach == null ? undefined : hold.onViewport}
            onScroll={scrolled}
            scrollEventThrottle={64}
            style={styles.grow}
            contentContainerStyle={[
              phone
                ? { ...phonePadding, paddingTop: (banded ? 0 : insets.top) + tokens.spaceXxs }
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
            {page(underStrip, reach == null ? null : hold.topControls)}
          </ScrollView>
        </>
      )}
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
