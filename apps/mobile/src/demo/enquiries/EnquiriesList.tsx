import { formattingLocale, searching } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { SearchField, SearchRow } from '../../components/EventsSearch.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { ListTop } from '../../components/ListTop.tsx';
import { Refreshing } from '../../components/Refreshing.tsx';
import { Back } from '../../components/SettingsParts.tsx';
import { Notice } from '../../components/Notice.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { kindOf, useShell } from '../../components/settingsShell.ts';
import {
  HeadCount,
  LoadingBlock,
  Row,
  RowList,
  SectionHead,
  SunkTabs,
  TextAction,
} from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { AssignedToMe, EmptyTab, EnquiryTabs } from '../../components/EnquiryParts.tsx';
import { tokens } from '../../theme/tokens.ts';
import { backToEvents } from '../events/EventFrame.tsx';
import { OfflineBand } from '../events/EventsList.tsx';
import { Bell } from '../settings/Frame.tsx';
import { nextFor, openOrder, relativeWords } from './ConsultationsModel.ts';
import { EnquiriesFrame } from './EnquiriesFrame.tsx';
import {
  type Enquiry,
  type EnquiryState,
  type EnquiryTab,
  NOW,
  type Results,
  asQuery,
  assignedWords,
  byTab,
  changedWords,
  resultsOf,
  startOf,
  visibleTo,
  whatLine,
} from './EnquiriesModel.ts';
import { W } from './EnquiriesWords.ts';
import { EnquiryForm } from './EnquiryForm.tsx';
import { type NewStart } from './EnquiryFormModel.ts';
import { ErasedChip, WarningLine } from './ErasedParts.tsx';
import {
  ERASE_WORDS as E,
  type ErasedEnquiry,
  type Landing,
  backQuery,
  eraseListStart,
  erasedTitle,
  landedStart,
  shortDay,
  warnsOn,
} from './EraseModel.ts';
import { keepMade } from './made.ts';

const SEARCH_PAUSE_MS = 300;
/** The searching state holds its pause long enough to be seen, then searches as typing would. */
const PAUSE_SHOWN_MS = 2500;
const REFRESH_MS = 1200;

export function enquiryHref(id: string, query: string): Href {
  return `/demo/enquiries/${id}${query === '' ? '' : `?${query}`}` as Href;
}

/** Enquiries (sc-31226) with its search (sc-42749): Search enquiries over Open, Won and Lost; while something is searched, one set of results grouped by tab. */
export function EnquiriesList({
  state,
  newStart = null,
  landing = null,
}: {
  state: EnquiryState;
  newStart?: NewStart | null;
  landing?: Landing | null;
}) {
  const { t } = useTranslation();
  const shell = useShell();
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const landedTab = landing?.tab ?? null;
  const landedMine = landing?.mine ?? null;
  const landedId = landing?.deleted ?? null;
  const start = useMemo(
    () =>
      landedStart(eraseListStart(state, startOf(state)), {
        tab: landedTab,
        mine: landedMine,
        deleted: landedId,
      }),
    [state, landedTab, landedMine, landedId],
  );
  const [tab, setTab] = useState<EnquiryTab>(start.tab);
  const [typed, setTyped] = useState(start.typed);
  const [searched, setSearched] = useState(start.pausing ? '' : start.typed);
  const [mine, setMine] = useState(start.viewer.mine);
  const [offline, setOffline] = useState(start.offline);
  const [listFailed, setListFailed] = useState(start.listFailed);
  const [searchFailed, setSearchFailed] = useState(start.searchFailed);
  const [refreshing, setRefreshing] = useState(start.refreshing);
  const [making, setMaking] = useState(newStart == null ? 0 : 1);
  const [newOpen, setNewOpen] = useState(newStart != null);
  const newOpener = useRef<ViewInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const firstPause = useRef(start.pausing);
  const viewer = useMemo(() => ({ person: start.viewer.person, mine }), [start, mine]);
  const manages = viewer.person.role !== 'member';
  const wide = shell.layout !== 'phone';
  const tabs = useMemo(() => {
    const sorted = byTab(visibleTo(start.enquiries, viewer));

    return { ...sorted, open: openOrder(sorted.open, nextFor) };
  }, [start, viewer]);
  const results = useMemo(
    () => (searching(searched) ? resultsOf(start.enquiries, viewer, searched) : null),
    [searched, start, viewer],
  );

  useEffect(() => {
    if (start.pausing) field.current?.focus();
  }, [start]);

  useEffect(() => {
    if (start.told != null) shell.tell(start.told);
  }, [start, shell]);

  useEffect(() => {
    if (!refreshing || start.refreshing) return undefined;
    const later = setTimeout(() => setRefreshing(false), REFRESH_MS);

    return () => clearTimeout(later);
  }, [refreshing, start]);

  useEffect(() => {
    if (typed === searched || typed.trim() === '') return undefined;
    const wait = setTimeout(
      () => {
        firstPause.current = false;
        setSearched(typed);
      },
      firstPause.current ? PAUSE_SHOWN_MS : SEARCH_PAUSE_MS,
    );

    return () => clearTimeout(wait);
  }, [typed, searched]);

  const onTyped = (value: string) => {
    setTyped(value);
    if (value.trim() !== '') return;
    setSearched('');
    setSearchFailed(false);
  };
  const as = asQuery(viewer.person);
  const openNew = () => {
    setMaking((times) => times + 1);
    setNewOpen(true);
  };
  const newScreen = making > 0 && (
    <EnquiryForm
      key={making}
      open={newOpen}
      viewer={viewer.person}
      start={making === 1 ? newStart : null}
      editing={null}
      locale={locale}
      opener={newOpener}
      onClose={() => setNewOpen(false)}
      onSaved={(made) => {
        keepMade(made);
        setNewOpen(false);
        router.push(enquiryHref(made.id, ['saved=1', as].filter(Boolean).join('&')));
      }}
      onOpenSame={(id) => {
        setNewOpen(false);
        router.push(enquiryHref(id, as));
      }}
    />
  );
  const clearSearch = () => {
    setTyped('');
    setSearched('');
    setSearchFailed(false);
  };
  const back = backQuery(state, tab, mine);
  const row = (enquiry: ErasedEnquiry) => {
    const erased = enquiry.erased != null;
    const typeWord = (type: NonNullable<Enquiry['type']>) => t(`eventTypes.${type}`);
    const what = erased ? null : whatLine(enquiry, typeWord, W.noDate, NOW, locale);
    const title = erased ? erasedTitle(enquiry, typeWord, locale) : enquiry.client;
    const who = assignedWords(enquiry, W.notAssigned);
    const when = changedWords(enquiry.changedAt, NOW, locale);
    const next = enquiry.tab === 'open' ? nextFor(enquiry) : null;
    const consultation = next == null ? null : relativeWords(next, locale);
    const warnDay = warnsOn(enquiry, next);
    const warning = warnDay == null ? null : E.warning(shortDay(warnDay, locale));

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
              {consultation != null && (
                <View style={styles.next}>
                  <Glyph name="users" size={15} ink={tokens.colorAccentText} weight={2.4} />
                  <Text size={14} weight="semibold" accessible={false} style={styles.accent}>
                    {consultation}
                  </Text>
                </View>
              )}
            </View>
          }
          value={wide ? when : undefined}
          opens
          accessibilityLabel={[
            title,
            what,
            erased ? E.erased : null,
            who,
            when,
            consultation,
            warning,
          ]
            .filter((part) => part != null)
            .join(', ')}
          accessibilityRole="link"
          onPress={() =>
            router.push(
              enquiryHref(
                enquiry.id,
                [as, 'from=list', `back=${encodeURIComponent(back)}`].filter(Boolean).join('&'),
              ),
            )
          }
          testID={`enquiries.row.${enquiry.id}`}
        />
      ),
    };
  };

  const kind = kindOf(shell.layout);
  const backPill = (
    <Back label={t('todayScreen.tab.events')} onPress={backToEvents} testID="enquiries.back" />
  );
  const top = (
    <>
      {kind === 'tabletPortrait' && backPill}
      <ListTop
        kind={kind}
        title={W.enquiries}
        pill={backPill}
        bell={<Bell tell={shell.tell} />}
        primary={{
          label: W.newEnquiry,
          onPress: openNew,
          testID: 'enquiries.new',
        }}
        under={refreshing && <Refreshing testID="enquiries.refreshing" />}
      />
    </>
  );

  if (start.loading)
    return (
      <EnquiriesFrame band={null} overlay={newScreen}>
        {top}
        <SearchRow
          offline={false}
          field={
            <SearchField
              typed=""
              off
              label={W.search}
              width={shell.layout === 'portrait' ? 420 : shell.layout === 'landscape' ? 440 : null}
              onTyped={() => undefined}
              onSearch={() => undefined}
              onClear={() => undefined}
              testID="enquiries.search"
            />
          }
          filter={manages && <AssignedToMe on={mine} off onPress={() => undefined} />}
        />
        <SunkTabs />
        <LoadingBlock words={W.loading} height={0} />
      </EnquiriesFrame>
    );

  if (listFailed)
    return (
      <EnquiriesFrame band={null} overlay={newScreen}>
        {top}
        <Failed
          words={W.listFailed}
          onRetry={() => setListFailed(false)}
          testID="enquiries.failed"
        />
      </EnquiriesFrame>
    );

  const tabRows = tabs[tab];

  return (
    <EnquiriesFrame
      band={offline && <OfflineBand onRetry={() => setOffline(false)} />}
      overlay={newScreen}
      refresh={{ refreshing, onRefresh: () => setRefreshing(true) }}
    >
      {top}
      <SearchRow
        offline={offline}
        field={
          <SearchField
            typed={typed}
            off={offline}
            label={W.search}
            width={shell.layout === 'portrait' ? 420 : shell.layout === 'landscape' ? 440 : null}
            onTyped={onTyped}
            onSearch={() => {
              firstPause.current = false;
              setSearched(typed);
            }}
            onClear={clearSearch}
            testID="enquiries.search"
            ref={field}
          />
        }
        filter={
          manages && <AssignedToMe on={mine} off={offline} onPress={() => setMine((was) => !was)} />
        }
      />
      {results != null && !offline ? (
        searchFailed ? (
          <Failed
            words={W.searchFailed}
            onRetry={() => setSearchFailed(false)}
            testID="enquiries.search.failed"
          />
        ) : (
          <EnquiryResults
            results={results}
            typed={searched}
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
            counts={{ open: tabs.open.length, won: tabs.won.length, lost: tabs.lost.length }}
            onTab={setTab}
          />
          {tabRows.length === 0 ? (
            <EmptyTab tab={tab} onNew={openNew} />
          ) : (
            <RowList items={tabRows.map(row)} />
          )}
        </>
      )}
    </EnquiriesFrame>
  );
}

/** The total, read out as it changes; then each group with its name and count, or what found nothing. Never the empty tab's line, never New enquiry. */
function EnquiryResults({
  results,
  typed,
  row,
  onClear,
}: {
  results: Results;
  typed: string;
  row: (enquiry: Enquiry) => { key: string; inset: number; row: ReactNode };
  onClear: () => void;
}) {
  const words = W.count(results.count);

  useReadOut(words);

  return (
    <View style={styles.results}>
      <View style={styles.countRow}>
        <Text size={16} weight="semibold" style={styles.figures} testID="enquiries.count">
          {words}
        </Text>
      </View>
      {results.count === 0 ? (
        <View style={styles.noMatch} testID="enquiries.noMatch">
          <Text size={18} weight="bold" accessibilityRole="header" style={styles.emptyTitle}>
            {W.noMatch}
          </Text>
          <Text size={15} weight="medium" style={[styles.secondary, styles.emptyLine]}>
            {W.searched(typed.trim())}
          </Text>
          <View style={styles.noMatchActions}>
            <ClearSearch onPress={onClear} />
          </View>
        </View>
      ) : (
        <View style={styles.groups}>
          {results.groups.map((group) => (
            <View key={group.tab} testID={`enquiries.group.${group.tab}`}>
              <SectionHead
                title={W.tabs[group.tab]}
                right={<HeadCount text={String(group.enquiries.length)} />}
              />
              <RowList items={group.enquiries.map(row)} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function ClearSearch({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();

  return (
    <TextAction
      label={t('eventsSearch.clearSearch')}
      onPress={onPress}
      testID="enquiries.noMatch.clearSearch"
    />
  );
}

/** As Events' list says it: the broken Notice, then Try again. */
export function Failed({
  words,
  onRetry,
  testID,
}: {
  words: string;
  onRetry: () => void;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.failed} accessibilityRole="alert">
      <Notice tone="broken" mark={tokens.marks.broken.glyph} body={words} announce />
      <PrimaryButton label={t('eventsScreen.retry')} onPress={onRetry} testID={testID} />
    </View>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  accent: { flexShrink: 1, color: tokens.colorAccentText },
  below: { gap: 2 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  emptyTitle: { letterSpacing: -0.18, lineHeight: 18 * 1.25 },
  emptyLine: { lineHeight: 15 * 1.45 },
  results: { gap: 18 },
  countRow: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  groups: { gap: tokens.spaceMd },
  noMatch: { gap: tokens.spaceXs, paddingTop: tokens.spaceXxs },
  noMatchActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space3xl },
  failed: { gap: tokens.spaceLg },
});
