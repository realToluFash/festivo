import { type ReactNode, type RefObject, useRef } from 'react';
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

import { sidePadding } from '../../components/bodyEdges.ts';
import { Back } from '../../components/SettingsParts.tsx';
import { demoAnchorsUnderBand } from '../../components/heldOffset.ts';
import { kindOf, useShell } from '../../components/settingsShell.ts';
import { RefreshingTitle } from '../../components/Refreshing.tsx';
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
  OfflineAnchoredPage,
  OfflineBandOverlay,
  useBandHold,
  useOfflinePageAnchor,
  useOfflineScrollInset,
} from '../../components/OfflineScrollHold.tsx';
import { ReachBand, useReach } from '../bandHolds/Reach.tsx';
import { useHeldRefresh } from './HeldRefresh.tsx';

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
  showsRefreshing = false,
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
  anchorsBand?: boolean;
  showsRefreshing?: boolean;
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
  const reach = useReach();
  const heldRefresh = useHeldRefresh();
  const reloading = showsRefreshing ? (heldRefresh ?? reach?.reloading) : undefined;
  const reaching = reach != null;
  const fallback = useRef<ScrollViewInstance>(null);
  const scroll = scrollRef ?? fallback;
  const phone = shell.layout === 'phone';
  const landscape = shell.layout === 'landscape';
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const banded = band != null || reach?.band != null;
  const anchored = reaching && demoAnchorsUnderBand(Platform.OS, kindOf(shell.layout), anchorsBand);
  const fixedTop = phone && (anchored || banded);
  const hold = useBandHold(scroll, false, banded);
  const scrollInset = useOfflineScrollInset(anchored && banded);
  const anchor = useOfflinePageAnchor(anchored ? scrollInset.inset : undefined, scroll, landscape);
  const slot = anchored ? null : reaching ? (
    <BandSlot onLayout={hold.onBand}>{band ?? <ReachBand />}</BandSlot>
  ) : (
    band
  );
  const bandOverlay = anchored && (
    <OfflineBandOverlay {...scrollInset}>{band ?? <ReachBand />}</OfflineBandOverlay>
  );
  const topControls = anchored ? anchor.topControls : reaching ? hold.topControls : null;
  const contentStyle = landscape
    ? styles.pane
    : phone
      ? {
          paddingTop: (fixedTop ? 0 : insets.top) + tokens.spaceXxs,
          ...sidePadding(tokens.spaceXxl, insets),
          paddingBottom: foot + bar + tokens.space6xl * 2,
        }
      : {
          paddingTop: tokens.spaceXl,
          paddingHorizontal: tokens.space5xl,
          paddingBottom: insets.bottom + tokens.space6xl * 2,
        };
  const content = landscape ? (
    <>
      {title != null && (
        <PageTitle
          text={title}
          size={PANE_TITLE}
          look={paneTitle}
          onDrawn={onDrawn}
          cap={cap}
          reloading={reloading}
        />
      )}
      <TitleCap.Provider key="blocks" value={cap}>
        <View style={styles.blocks}>{children}</View>
      </TitleCap.Provider>
    </>
  ) : (
    <>
      <HoldsTopControls value={topControls}>
        <BandTopControls style={styles.top} topInset={phone && !fixedTop ? insets.top : 0}>
          <View style={styles.grow}>
            {backTo != null && (
              <TitleCap.Provider value={cap}>
                <Back {...backTo} />
              </TitleCap.Provider>
            )}
            {phone && backTo == null && <OrgPill />}
          </View>
          {phone && <Bell tell={shell.tell} />}
        </BandTopControls>
      </HoldsTopControls>
      {title == null ? (
        <View style={styles.untitled} />
      ) : (
        <PageTitle
          text={title}
          size={PAGE_TITLE}
          look={pageTitle}
          onDrawn={onDrawn}
          cap={cap}
          reloading={reloading}
        />
      )}
      <TitleCap.Provider key="blocks" value={cap}>
        <View style={styles.blocks}>{children}</View>
      </TitleCap.Provider>
    </>
  );
  const scroller = (
    <ScrollView
      ref={scroll}
      maintainVisibleContentPosition={anchored ? anchor.maintainVisibleContentPosition : undefined}
      onContentSizeChange={anchored ? anchor.onContentSizeChange : undefined}
      onScrollBeginDrag={anchored ? anchor.onScrollBeginDrag : undefined}
      onLayout={
        anchored
          ? landscape
            ? anchor.onViewport
            : undefined
          : reaching
            ? hold.onViewport
            : undefined
      }
      onScroll={(event) => {
        if (anchored) anchor.onScroll(event);
        else hold.onScroll(event);
        onScroll?.(event);
      }}
      scrollEventThrottle={anchored ? 16 : 64}
      style={styles.grow}
      contentContainerStyle={
        anchored
          ? { minHeight: anchor.minHeight }
          : [contentStyle, reaching && { minHeight: hold.viewportFloor }]
      }
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {anchored ? (
        <OfflineAnchoredPage inset={scrollInset.inset} onLayout={anchor.onRowsLayout}>
          <View style={contentStyle}>{content}</View>
        </OfflineAnchoredPage>
      ) : (
        content
      )}
    </ScrollView>
  );

  if (!phone)
    return (
      <Landscape
        column={column ?? shell.listColumn}
        band={slot}
        bandOverlay={bandOverlay}
        columnInset={scrollInset.inset}
        uprightTop={landscape ? undefined : <PortraitTop />}
      >
        {scroller}
        {toast != null && (
          <PageToast
            {...toast}
            bottom={landscape ? tokens.spaceLg : Math.max(insets.bottom, tokens.spaceLg)}
          />
        )}
      </Landscape>
    );

  return (
    <View style={styles.page}>
      {fixedTop && <View style={{ height: insets.top }} />}
      {anchored ? (
        <View style={styles.grow}>
          {scroller}
          {bandOverlay}
        </View>
      ) : (
        <>
          {slot}
          {scroller}
        </>
      )}
      <View style={[styles.statusStrip, { height: insets.top }]} pointerEvents="none" />
      {bar > 0 && <TabBarFade />}
      <SettingsTabBar bottom={foot} />
      {toast != null && <PageToast {...toast} bottom={foot + bar + tokens.spaceLg} />}
    </View>
  );
}

function PageTitle({
  text,
  size,
  look,
  onDrawn,
  cap,
  reloading,
}: {
  text: string;
  size: number;
  look: { letterSpacing: number };
  onDrawn: (size: number) => void;
  cap: number | null;
  reloading: boolean | undefined;
}) {
  if (reloading != null)
    return (
      <RefreshingTitle
        size={size}
        accessibilityRole="header"
        style={look}
        rowStyle={styles.title}
        onDrawn={onDrawn}
        cap={cap}
        refresh={{ visible: reloading, testID: 'demo.settings.refreshing' }}
      >
        {text}
      </RefreshingTitle>
    );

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
  top: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  title: { paddingTop: 14, paddingBottom: tokens.spaceXl },
  untitled: { height: tokens.spaceXl },
  blocks: { gap: 18 },
});
