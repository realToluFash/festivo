import { ApiError, type EnquiryList, type EnquiryRow } from '@soirely/api-client';
import type { EventType } from '@soirely/domain';
import { type Href, Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { DESTINATION_HREF } from '../kit/appNav.ts';
import {
  changedWords,
  enquiriesUnlocked,
  enquiryHref,
  erasedTitle,
  personWords,
  shortDay,
  takeEnquiryDeleted,
  whatLine,
} from '../kit/enquiries.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { useOffline, usePullToRefresh } from '../offline.ts';
import { afterFailedLoad } from '../offlineLoad.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { AppFrame } from './AppFrame.tsx';
import { ErasedChip, WarningLine } from './EnquiryErased.tsx';
import { AssignedToMe, EmptyTab, type EnquiryTab, EnquiryTabs } from './EnquiryParts.tsx';
import { EnquiryFormScreen } from './EnquiryFormScreen.tsx';
import { EventsFailed } from './Events.tsx';
import { type ListAndPageSpacing, ListAndPage, useListAndPageLayout } from './ListAndPage.tsx';
import { LIST_EDGES, LIST_GAP } from './listFrame.ts';
import { Refreshing } from './Refreshing.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Arrived } from './Skeleton.tsx';
import { LoadingBlock, PageToast, Row, RowList, SunkTabs } from './Summary.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { phoneTabBarClearance } from './TodayCover.tsx';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'locked' }
  | { kind: 'loaded'; list: EnquiryList; refreshing: boolean };

const LOADING: Load = { kind: 'loading' };

/** Enquiries (sc-31226), pushed from Events with Events still selected: Open, Won and Lost with their counts, Assigned to me for Owners and Admins, and New enquiry. */
export function EnquiriesScreen() {
  const { t } = useTranslation();
  const { kind } = useListAndPageLayout(SPACING, 'nothing');
  const { organisation } = useSignedIn();
  const organisationId = organisation?.id;
  const unlocked = enquiriesUnlocked(organisation);
  const title = useRef<TextHandle>(null);
  const now = useServerNow();
  const locale = dateLocale();
  const [tab, setTab] = useState<EnquiryTab>('open');
  const [mine, setMine] = useState(false);
  const [load, setLoad] = useState<Load>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const [making, setMaking] = useState(0);
  const [newOpen, setNewOpen] = useState(false);
  const newOpener = useRef<ViewInstance>(null);
  const shown = useRef(false);
  const [deleted, setDeleted] = useState(false);
  const insets = useSafeAreaInsets();

  const reload = useCallback(() => {
    setLoad((before) => (before.kind === 'loaded' ? { ...before, refreshing: true } : LOADING));
    setAttempt((n) => n + 1);
  }, []);

  const { watch, freshen, stale } = useOffline({
    loaded: load.kind === 'loaded',
    reload,
    focusTitle: () => moveScreenReaderFocus(title.current),
  });
  const pull = usePullToRefresh(load.kind === 'loaded' && load.refreshing, stale?.retry ?? freshen);

  useEffect(() => {
    if (organisationId == null || !unlocked) return;
    let live = true;

    watch(api.enquiries(organisationId, tab, mine)).then(
      (list) => live && setLoad({ kind: 'loaded', list, refreshing: false }),
      (error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.is('plan_required')) setLoad({ kind: 'locked' });
        else setLoad((before) => afterFailedLoad(before, error, { kind: 'failed' }));
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, unlocked, tab, mine, attempt, watch]);

  // A change made on an enquiry's page shows on the way back; live updates are not in this story.
  useFocusEffect(
    useCallback(() => {
      if (takeEnquiryDeleted()) setDeleted(true);
      if (shown.current) reload();
      shown.current = true;
    }, [reload, setDeleted]),
  );

  if (organisation != null && (!unlocked || load.kind === 'locked'))
    return <Redirect href={DESTINATION_HREF.events} />;

  const backToEvents = () =>
    router.canGoBack() ? router.back() : router.replace(DESTINATION_HREF.events);
  const assigns = load.kind === 'loaded' && load.list.may.assign;
  const openNew = () => {
    setMaking((times) => times + 1);
    setNewOpen(true);
  };
  const choose = (next: { tab?: EnquiryTab; mine?: boolean }) => {
    setLoad((before) => (before.kind === 'loaded' ? { ...before, refreshing: true } : LOADING));
    if (next.tab != null) setTab(next.tab);
    if (next.mine != null) setMine(next.mine);
  };

  const row = (enquiry: EnquiryRow) => {
    const erased = enquiry.erasedAt != null;
    const typeWord = (type: EventType) => t(`eventTypes.${type}`);
    const what = erased ? null : whatLine(enquiry, typeWord, t('enquiries.noDate'), now, locale);
    const title = erased
      ? erasedTitle(enquiry, t('enquiries.erased.title'), typeWord, locale)
      : (enquiry.clientName ?? '');
    const who = personWords(enquiry.assignedTo, t, false);
    const when = changedWords(enquiry.changedAt, now, locale);
    const warning =
      enquiry.erasesOn == null
        ? null
        : t('enquiries.erased.warning', { date: shortDay(enquiry.erasesOn, locale) });
    const wide = kind !== 'phone';

    return {
      key: enquiry.id,
      inset: 0,
      row: (
        <Row
          title={title}
          line={what ?? undefined}
          below={
            <View style={styles.below}>
              {erased && <ErasedChip testID={`enquiries.row.${enquiry.id}.erased`} />}
              <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
                {wide ? who : `${who} · ${when}`}
              </Text>
              {warning != null && (
                <WarningLine words={warning} testID={`enquiries.row.${enquiry.id}.warning`} />
              )}
            </View>
          }
          value={wide ? when : undefined}
          opens
          accessibilityLabel={[
            title,
            what,
            erased ? t('enquiries.erased.chip') : null,
            who,
            when,
            warning,
          ]
            .filter((part) => part != null)
            .join(', ')}
          accessibilityRole="link"
          onPress={() => router.push(enquiryHref(enquiry.id) as Href)}
          testID={`enquiries.row.${enquiry.id}`}
        />
      ),
    };
  };

  const list =
    load.kind === 'loading' || load.kind === 'locked' ? (
      <View style={styles.stack}>
        <SunkTabs />
        <LoadingBlock words={t('enquiries.loading')} height={0} />
      </View>
    ) : load.kind === 'failed' ? (
      <EventsFailed words={t('enquiries.listFailed')} onRetry={reload} testID="enquiries.failed" />
    ) : (
      <Arrived style={styles.stack}>
        {load.list.may.assign && (
          <View style={styles.filter}>
            <AssignedToMe
              on={load.list.mine}
              off={stale != null}
              onPress={() => choose({ mine: !mine })}
            />
          </View>
        )}
        <EnquiryTabs tab={tab} counts={load.list.counts} onTab={(next) => choose({ tab: next })} />
        {load.list.status !== tab ? null : load.list.enquiries.length === 0 ? (
          <EmptyTab tab={tab} onNew={stale == null ? openNew : null} />
        ) : (
          <RowList items={load.list.enquiries.map(row)} />
        )}
      </Arrived>
    );

  return (
    <AppFrame
      current="events"
      top="scrolls"
      title={t('enquiries.title')}
      titleRef={title}
      offline={stale}
      back={{ label: t('enquiries.back'), onPress: backToEvents, systemBack: true }}
      underTitle={
        load.kind === 'loaded' && load.refreshing ? (
          <Refreshing testID="enquiries.refreshing" />
        ) : null
      }
      primary={{
        label: t('enquiries.newEnquiry'),
        onPress: openNew,
        testID: 'enquiries.new',
        ref: newOpener,
      }}
      listUnderTabs
    >
      <ListAndPage
        kind={kind}
        list={list}
        listRefresh={load.kind === 'loaded' ? <RefreshControl {...pull} /> : undefined}
        page={null}
        pageInFront={false}
        pageless
        pageKey=""
        back={{ label: t('enquiries.back'), onPress: backToEvents, testID: 'enquiries.back' }}
        spacing={SPACING}
      />
      {organisation != null && making > 0 && (
        <EnquiryFormScreen
          key={making}
          open={newOpen}
          organisation={organisation}
          assigns={assigns}
          editing={null}
          opener={newOpener}
          onClose={() => setNewOpen(false)}
          onSaved={(saved) => {
            setNewOpen(false);
            router.push(`${enquiryHref(saved.id)}?saved=1` as Href);
          }}
          onOpenSame={(id) => {
            setNewOpen(false);
            router.push(enquiryHref(id) as Href);
          }}
        />
      )}
      {deleted && (
        <PageToast
          words={t('enquiries.deleted')}
          onClose={() => setDeleted(false)}
          bottom={
            kind === 'phone'
              ? phoneTabBarClearance(insets.bottom) + tokens.spaceMd
              : Math.max(insets.bottom, tokens.spaceLg)
          }
        />
      )}
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceMd },
  filter: { flexDirection: 'row' },
  secondary: { color: tokens.colorInkSecondary },
  below: { gap: 2 },
  phone: { ...LIST_EDGES.phone, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  portrait: { ...LIST_EDGES.tabletPortrait, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  landscape: { ...LIST_EDGES.tabletLandscape, gap: LIST_GAP },
  column: { gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
});

const SPACING: ListAndPageSpacing = {
  phone: styles.phone,
  tabletPortrait: styles.portrait,
  landscape: styles.landscape,
  column: styles.column,
  listWidth: 360,
  between: tokens.spaceXxl,
};
