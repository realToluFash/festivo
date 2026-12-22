import { type ReactNode, type RefObject, useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
import { anchorsUnderBand } from '../../components/heldOffset.ts';
import { useShell } from '../../components/settingsShell.ts';
import { Refreshing } from '../../components/Refreshing.tsx';
import { PageToast, type PageToastProps } from '../../components/Summary.tsx';
import { Text, TitleCap } from '../../components/Text.tsx';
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
  const reach = useReach();
  const reaching = reach != null;
  const fallback = useRef<ScrollViewInstance>(null);
  const scroll = scrollRef ?? fallback;
  const phone = shell.layout === 'phone';
  const landscape = shell.layout === 'landscape';
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const banded = band != null || reach?.band != null;
  const anchored = reaching && anchorsUnderBand(Platform.OS, shell.layout, anchorsBand);
  const fixedTop = phone && (anchored || banded);
  const hold = useBandHold(scroll, false, banded);
  const scrollInset = useOfflineScrollInset(anchored && banded);
  const anchor = useOfflinePageAnchor(anchored ? scrollInset.inset : undefined, scroll);
  const slot =
    reaching && !anchored ? (
      <BandSlot onLayout={hold.onBand}>{band ?? <ReachBand />}</BandSlot>
    ) : (
      band
    );
  const topControls = anchored ? anchor.topControls : reaching ? hold.topControls : null;
  const contentStyle = landscape
    ? styles.pane
    : phone
      ? {
          paddingTop: (fixedTop ? 0 : insets.top) + tokens.spaceXxs,
          paddingHorizontal: tokens.spaceXxl,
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
          reloading={reach?.reloading}
        />
      )}
      <TitleCap.Provider value={cap}>{children}</TitleCap.Provider>
    </>
  ) : (
    <>
      <HoldsTopControls value={topControls}>
        <BandTopControls style={styles.top} topInset={phone && !fixedTop ? insets.top : 0}>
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
        <PageTitle
          text={title}
          size={PAGE_TITLE}
          look={pageTitle}
          onDrawn={onDrawn}
          cap={cap}
          reloading={reach?.reloading}
        />
      )}
      <TitleCap.Provider value={cap}>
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
      onLayout={reaching && !anchored ? hold.onViewport : undefined}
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

  if (landscape)
    return (
      <Landscape column={column ?? shell.listColumn} band={slot}>
        {scroller}
        {toast != null && <PageToast {...toast} bottom={tokens.spaceLg} />}
      </Landscape>
    );

  return (
    <View style={styles.page}>
      {!phone && <PortraitTop />}
      {fixedTop && <View style={{ height: insets.top }} />}
      {anchored ? (
        <View style={styles.grow}>
          {scroller}
          <OfflineBandOverlay {...scrollInset}>{band ?? <ReachBand />}</OfflineBandOverlay>
        </View>
      ) : (
        <>
          {slot}
          {scroller}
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

/** Where a page can reload, Refreshing… is laid out whether or not it shows: at the row's end where it fits beside the whole title, else on a line kept for it, so its coming and going moves nothing (sc-188919). */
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
  return (
    <View style={styles.titleRow}>
      <View style={styles.title}>
        <Title size={size} accessibilityRole="header" style={look} onDrawn={onDrawn}>
          {text}
        </Title>
      </View>
      {reloading != null && (
        <View
          style={[styles.status, !reloading && styles.idle]}
          accessibilityElementsHidden={!reloading}
          importantForAccessibility={reloading ? 'auto' : 'no-hide-descendants'}
        >
          <TitleCap.Provider value={cap}>
            {reloading ? (
              <Refreshing testID="demo.settings.refreshing" wraps />
            ) : (
              <RefreshingPlace />
            )}
          </TitleCap.Provider>
        </View>
      )}
    </View>
  );
}

/** The room Refreshing… takes, kept with nothing turning in it while no load is out. */
function RefreshingPlace() {
  const { t } = useTranslation();

  return (
    <View style={styles.place}>
      <View style={styles.mark} />
      <Text size={tokens.typeBody.size}>{t('eventsScreen.refreshing')}</Text>
    </View>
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
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceMd,
    rowGap: tokens.spaceXxs,
    paddingTop: 14,
    paddingBottom: tokens.spaceXl,
  },
  title: { flexGrow: 1, maxWidth: '100%' },
  status: { maxWidth: '100%' },
  idle: { opacity: 0 },
  place: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm, flexShrink: 1 },
  mark: { width: 16, height: 16 },
  untitled: { height: tokens.spaceXl },
  blocks: { gap: 18 },
});
