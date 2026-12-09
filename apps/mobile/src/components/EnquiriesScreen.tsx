import {
  ApiError,
  ENQUIRY_STATUSES,
  type EnquiryList,
  type EnquiryRow,
  type EnquirySearchResults,
} from '@soirely/api-client';
import { type EventType, nextConsultationWords, readerZoneOf, searching } from '@soirely/domain';
import { type Href, Redirect, router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RefreshControl,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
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
import { SearchField, SearchRow } from './EventsSearch.tsx';
import { Glyph } from './Glyph.tsx';
import { type ListAndPageSpacing, ListAndPage, useListAndPageLayout } from './ListAndPage.tsx';
import { LIST_EDGES, LIST_GAP } from './listFrame.ts';
import { Refreshing } from './Refreshing.tsx';
import { useReadOut } from './ReadOut.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Arrived } from './Skeleton.tsx';
import {
  HeadCount,
  LoadingBlock,
  PageToast,
  Row,
  RowList,
  SectionHead,
  SunkTabs,
  TextAction,
} from './Summary.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { phoneTabBarClearance } from './TodayCover.tsx';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'locked' }
  | { kind: 'loaded'; list: EnquiryList; refreshing: boolean };

const LOADING: Load = { kind: 'loading' };

type Found = { kind: 'failed' } | { kind: 'found'; results: EnquirySearchResults };

/** How long typing rests before it searches; Return searches at once. */
const SEARCH_PAUSE_MS = 300;

const SEARCH_WIDTH: Record<'phone' | 'tabletPortrait' | 'tabletLandscape', number | null> = {
  phone: null,
  tabletPortrait: 420,
  tabletLandscape: 440,
};

/** Enquiries (sc-31226), pushed from Events with Events still selected: Open, Won and Lost with their counts, Assigned to me for Owners and Admins, and New enquiry. Search enquiries above them (sc-42749) lives while this screen does, under any enquiry opened from it. */
export function EnquiriesScreen() {
  const { t } = useTranslation();
  const { kind } = useListAndPageLayout(SPACING, 'nothing');
  const { organisation, account } = useSignedIn();
  const zone = readerZoneOf(account?.timezone);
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
  const field = useRef<TextInputInstance>(null);
  const [typed, setTyped] = useState('');
  const [searched, setSearched] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [searchAttempt, setSearchAttempt] = useState(0);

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
  const searchOff = stale != null;
  const term = !searchOff && searching(searched) ? searched.trim() : null;

  if (term == null && found != null) setFound(null);

  useEffect(() => {
    if (typed === searched || typed.trim() === '') return undefined;
    const wait = setTimeout(() => setSearched(typed), SEARCH_PAUSE_MS);

    return () => clearTimeout(wait);
  }, [typed, searched]);

  useEffect(() => {
    if (organisationId == null || !unlocked || term == null) return;
    let live = true;

    api.searchEnquiries(organisationId, term, mine).then(
      (results) => live && setFound({ kind: 'found', results }),
      () => live && setFound({ kind: 'failed' }),
    );

    return () => {
      live = false;
    };
  }, [organisationId, unlocked, term, mine, searchAttempt]);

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
      if (shown.current) {
        reload();
        setSearchAttempt((n) => n + 1);
      }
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

  const onTyped = (next: string) => {
    setTyped(next);
    if (next.trim() === '') setSearched('');
  };
  const clearSearch = () => {
    setTyped('');
    setSearched('');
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
    const next = enquiry.nextConsultation;
    const consultation =
      next == null
        ? null
        : (({ key, ...values }) => t(`enquiries.consultations.${key}`, values))(
            nextConsultationWords(next.startsAt, now, zone, locale),
          );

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
              {consultation != null && (
                <View style={styles.next}>
                  <Glyph name="users" size={15} ink={tokens.colorAccentText} weight={2.4} />
                  <Text size={14} weight="semibold" accessible={false} style={styles.accent}>
                    {consultation}
                  </Text>
                </View>
              )}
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
            consultation,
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
        <SearchRow
          offline={searchOff}
          field={
            <SearchField
              typed={typed}
              off={searchOff}
              label={t('enquiries.search.label')}
              width={SEARCH_WIDTH[kind]}
              onTyped={onTyped}
              onSearch={() => setSearched(typed)}
              onClear={clearSearch}
              testID="enquiries.search"
              ref={field}
            />
          }
          filter={
            load.list.may.assign && (
              <AssignedToMe
                on={load.list.mine}
                off={searchOff}
                onPress={() => choose({ mine: !mine })}
              />
            )
          }
        />
        {term != null && found != null ? (
          found.kind === 'failed' ? (
            <EventsFailed
              words={t('enquiries.search.failed')}
              onRetry={() => setSearchAttempt((n) => n + 1)}
              testID="enquiries.search.failed"
            />
          ) : (
            <EnquiryResults
              results={found.results}
              searched={searched.trim()}
              row={row}
              onClear={() => {
                clearSearch();
                field.current?.focus();
              }}
            />
          )
        ) : (
          <>
            <EnquiryTabs
              tab={tab}
              counts={load.list.counts}
              onTab={(next) => choose({ tab: next })}
            />
            {load.list.status !== tab ? null : load.list.enquiries.length === 0 ? (
              <EmptyTab tab={tab} onNew={stale == null ? openNew : null} />
            ) : (
              <RowList items={load.list.enquiries.map(row)} />
            )}
          </>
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

/** The total, read out as it changes; then each group with its name and count, in that tab's order, or what found nothing. Never the empty tab's line, never New enquiry. */
function EnquiryResults({
  results,
  searched,
  row,
  onClear,
}: {
  results: EnquirySearchResults;
  searched: string;
  row: (enquiry: EnquiryRow) => { key: string; inset: number; row: ReactNode };
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const words = t('enquiries.search.count', { count: results.total });

  useReadOut(words);

  return (
    <View style={styles.results}>
      <View style={styles.countRow}>
        <Text size={16} weight="semibold" style={styles.figures} testID="enquiries.count">
          {words}
        </Text>
      </View>
      {results.total === 0 ? (
        <View style={styles.noMatch} testID="enquiries.noMatch">
          <Text size={18} weight="bold" accessibilityRole="header" style={styles.emptyTitle}>
            {t('enquiries.search.noMatch')}
          </Text>
          <Text size={15} weight="medium" style={[styles.secondary, styles.emptyLine]}>
            {t('enquiries.search.searched', { search: searched })}
          </Text>
          <View style={styles.noMatchActions}>
            <TextAction
              label={t('eventsSearch.clearSearch')}
              onPress={onClear}
              testID="enquiries.noMatch.clearSearch"
            />
          </View>
        </View>
      ) : (
        <View style={styles.groups}>
          {ENQUIRY_STATUSES.filter((status) => results.results[status].length > 0).map((status) => (
            <View key={status} testID={`enquiries.group.${status}`}>
              <SectionHead
                title={t(`enquiries.tabs.${status}`)}
                right={<HeadCount text={String(results.counts[status])} />}
              />
              <RowList items={results.results[status].map(row)} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceMd },
  figures: { fontVariant: ['tabular-nums'] },
  emptyTitle: { letterSpacing: -0.18, lineHeight: 18 * 1.25 },
  emptyLine: { lineHeight: 15 * 1.45 },
  results: { gap: 18 },
  countRow: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  groups: { gap: tokens.spaceMd },
  noMatch: { gap: tokens.spaceXs, paddingTop: tokens.spaceXxs },
  noMatchActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space3xl },
  secondary: { color: tokens.colorInkSecondary },
  accent: { flexShrink: 1, color: tokens.colorAccentText },
  below: { gap: 2 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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
