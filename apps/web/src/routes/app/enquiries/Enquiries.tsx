import {
  ENQUIRY_STATUSES,
  type EnquiryList,
  type EnquiryRow,
  type EnquirySearchResults,
  type EnquiryStatus,
  type Membership,
} from '@soirely/api-client';
import { searching } from '@soirely/domain';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { readerZoneOf } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';

import { api } from '../../../api.ts';
import { EventsLoading } from '../../../components/EventsList.tsx';
import { FeatureLock } from '../../../components/FeatureLock.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { SearchField } from '../../../components/SearchField.tsx';
import {
  Chevron,
  DeskPage,
  Head,
  RowWords,
  TextAction,
  TitleRow,
} from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { useDeskLayers } from '../../../layers.ts';
import { keepsWhatLoaded, useOffline } from '../../../offline.ts';
import { useServerNow } from '../../../serverNow.ts';
import { useSession } from '../../../session.ts';
import { Toast } from '../../../components/Toast.tsx';
import { ErasedChip, Hourglass, deletedOf } from './EnquiryErase.tsx';
import { nextLine } from './consultationWords.ts';
import {
  NEW,
  changedWords,
  enquiryPath,
  erasedTitle,
  hasEnquiries,
  shortDay,
  whatLine,
} from './enquiryWords.ts';
import '../../../components/phoneFit.css';
import './enquiries.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; list: EnquiryList };

type Found =
  { kind: 'none' } | { kind: 'failed' } | { kind: 'found'; results: EnquirySearchResults };

const TYPING_PAUSE = 300;
const FIELD = 'enquiries-search';

/** What Enquiries keeps while the person stays in it: never in the address, as a search may be a client's phone or email (sc-42749). */
interface Look {
  tab: EnquiryStatus;
  setTab: (tab: EnquiryStatus) => void;
  mine: boolean;
  setMine: (mine: boolean) => void;
  typed: string;
  setTyped: (typed: string) => void;
  searched: string;
  search: (typed: string) => void;
}

/** /app/enquiries and the pages under it: the search, the tab and Assigned to me outlast opening an enquiry and coming back, and end on leaving Enquiries or a reload. */
export function EnquiriesArea() {
  const organisation = useSession().organisation;

  return <EnquiriesLook key={organisation?.id} />;
}

function EnquiriesLook() {
  const [tab, setTab] = useState<EnquiryStatus>('open');
  const [mine, setMine] = useState(false);
  const [typed, setTypedNow] = useState('');
  const [searched, setSearched] = useState('');

  useEffect(() => {
    if (typed === searched || typed.trim() === '') return undefined;
    const rest = window.setTimeout(() => setSearched(typed), TYPING_PAUSE);

    return () => window.clearTimeout(rest);
  }, [typed, searched]);

  const look: Look = {
    tab,
    setTab,
    mine,
    setMine,
    typed,
    setTyped: (next) => {
      setTypedNow(next);
      if (next.trim() === '') setSearched('');
    },
    searched,
    search: (next) => {
      setTypedNow(next);
      setSearched(next);
    },
  };

  return <Outlet context={look} />;
}

/** Enquiries (sc-31226): Open, Won and Lost with their counts, Open by last change; an Owner or an Admin may narrow it to their own. Search enquiries above them (sc-42749). */
export function Enquiries() {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!hasEnquiries(organisation)) {
    if (organisation.enquiriesAvailableOn == null) return <Navigate to="/app/events" replace />;

    return <LockedEnquiries key={organisation.id} plan={organisation.enquiriesAvailableOn} />;
  }

  return <EnquiriesOf key={organisation.id} organisation={organisation} />;
}

function LockedEnquiries({ plan }: { plan: NonNullable<Membership['enquiriesAvailableOn']> }) {
  const { t } = useTranslation();
  const title = t('nav.enquiries');
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <DeskPage layers={layers}>
      <div className="desk-page" inert={covered}>
        <div className="desk-column">
          <TitleRow title={title} />
          <FeatureLock title={title} plan={plan} feature={{ kind: 'enquiries' }} />
        </div>
      </div>
      <div ref={setHost} className="desk-layers" />
    </DeskPage>
  );
}

function EnquiriesOf({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const look = useOutletContext<Look>();
  const { tab, setTab, mine, setMine, searched } = look;
  const location = useLocation();
  const navigate = useNavigate();
  const [deleted, setDeleted] = useState(() => deletedOf(location.state));
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [found, setFound] = useState<Found>({ kind: 'none' });
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const { watch, refreshing } = useOffline({
    loaded: load.kind === 'loaded',
    reload: () => setRefresh((n) => n + 1),
    title,
  });

  useEffect(() => {
    let current = true;

    watch(api.enquiries(organisation.id, tab, mine)).then(
      (list) => current && setLoad({ kind: 'loaded', list }),
      (error: unknown) =>
        current &&
        setLoad((was) =>
          was.kind === 'loaded' && keepsWhatLoaded(error) ? was : { kind: 'failed' },
        ),
    );

    return () => {
      current = false;
    };
  }, [organisation.id, tab, mine, attempt, refresh, watch]);

  useEffect(() => {
    if (!deletedOf(location.state)) return;
    void navigate({ pathname: location.pathname }, { replace: true, state: null });
  }, [location, navigate]);

  const term = searching(searched) ? searched.trim() : null;

  useEffect(() => {
    if (term == null) return undefined;
    let current = true;

    api.searchEnquiries(organisation.id, term, mine).then(
      (results) => current && setFound({ kind: 'found', results }),
      () => current && setFound({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [organisation.id, term, mine, searchAttempt]);

  const list = load.kind === 'loaded' ? load.list : null;
  const manages = list?.may.assign === true;
  const shownSearch = term == null || found.kind === 'none' ? null : found;

  if (term == null && found.kind !== 'none') setFound({ kind: 'none' });

  const top = (
    <div>
      <header className="desk-top ev-top">
        <h1 ref={title} className="desk-title ev-title" tabIndex={-1}>
          {t('enquiries.title')}
        </h1>
        <Link className="ev-new" to={NEW}>
          <Glyph name="plus" size={18} weight={2.4} />
          <span>{t('enquiries.newEnquiry')}</span>
        </Link>
        {desk.bell}
      </header>
      {refreshing && (
        <p className="desk-line">
          <Refreshing />
        </p>
      )}
    </div>
  );

  const body = (): ReactNode => {
    if (load.kind === 'loading') return <EventsLoading />;
    if (load.kind === 'failed')
      return (
        <div className="notice notice-broken" role="alert">
          <span className="mark mark-broken" aria-hidden="true">
            ✕
          </span>
          <div className="notice-body">
            <p>{t('enquiries.listFailed')}</p>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setLoad({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            >
              {t('enquiries.tryAgain')}
            </button>
          </div>
        </div>
      );

    const shown = load.list;

    return (
      <>
        <div className="ev-search-row">
          <div className="ev-search" role="search">
            <SearchField
              label={t('enquiries.search.label')}
              clearLabel={t('eventsSearch.clearSearch')}
              value={look.typed}
              focusKey={FIELD}
              onChange={look.setTyped}
              onClear={() => look.search('')}
              onEnter={() => look.search(look.typed)}
            />
          </div>
          {manages && (
            <button
              type="button"
              className="ev-filter enq-mine"
              aria-pressed={mine}
              onClick={() => setMine(!mine)}
            >
              <span className="enq-box" aria-hidden="true">
                {mine && <Glyph name="tick" size={13} weight={3} />}
              </span>
              {t('enquiries.assignedToMe')}
            </button>
          )}
        </div>
        <p className="visually-hidden" role="status" aria-live="polite">
          {shownSearch?.kind === 'found'
            ? t('enquiries.search.count', { count: shownSearch.results.total })
            : ''}
        </p>
        {shownSearch == null ? (
          <EnquiryTabs tab={tab} counts={shown.counts} onPick={setTab}>
            {shown.status !== tab ? (
              <EventsLoading />
            ) : shown.enquiries.length === 0 ? (
              <div className="ev-none">
                <h2>{t(`enquiries.empty.${tab}.title`)}</h2>
                <p className="desk-line">{t(`enquiries.empty.${tab}.line`)}</p>
                {tab === 'open' && (
                  <div className="ev-none-actions">
                    <Link className="button button-primary" to={NEW}>
                      {t('enquiries.newEnquiry')}
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <ul className="desk-rows ev-rows">
                {shown.enquiries.map((enquiry) => (
                  <EnquiryRowLink key={enquiry.id} enquiry={enquiry} />
                ))}
              </ul>
            )}
          </EnquiryTabs>
        ) : shownSearch.kind === 'failed' ? (
          <div className="notice notice-broken" role="alert">
            <span className="mark mark-broken" aria-hidden="true">
              ✕
            </span>
            <div className="notice-body">
              <p>{t('enquiries.search.failed')}</p>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setSearchAttempt((n) => n + 1)}
              >
                {t('enquiries.tryAgain')}
              </button>
            </div>
          </div>
        ) : (
          <EnquiryResults
            results={shownSearch.results}
            searched={searched.trim()}
            onClear={() => {
              look.search('');
              document.querySelector<HTMLInputElement>(`input[data-focus="${FIELD}"]`)?.focus();
            }}
          />
        )}
      </>
    );
  };

  return (
    <div className="desk ev desk-page">
      <div className="ev-column">
        {top}
        {body()}
      </div>
      {deleted && <Toast words={t('enquiries.erase.deleted')} onClose={() => setDeleted(false)} />}
    </div>
  );
}

function EnquiryRowLink({ enquiry }: { enquiry: EnquiryRow }) {
  const { t } = useTranslation();
  const now = useServerNow();
  const locale = dateLocale();
  const typeWord = (type: string) => t(`eventTypes.${type}`);
  const who = enquiry.assignedTo?.name ?? t('enquiries.notAssigned');
  const when = changedWords(enquiry.changedAt, now, locale);
  const zone = readerZoneOf(useSession().timezone);
  const next = enquiry.nextConsultation;
  const whoLine = (
    <span key="who">
      {who}
      <span className="enq-when-inline"> · {when}</span>
    </span>
  );

  return (
    <li>
      <Link className="desk-row ev-row enq-row" to={enquiryPath(enquiry.id)}>
        <RowWords
          title={
            enquiry.erasedAt == null
              ? (enquiry.clientName ?? '')
              : erasedTitle(enquiry, t('enquiries.erase.erasedEnquiry'), typeWord, locale)
          }
          lines={
            enquiry.erasedAt == null
              ? [
                  whatLine(enquiry, typeWord, t('enquiries.noDate'), now, locale),
                  whoLine,
                  ...(next == null
                    ? []
                    : [
                        <span key="next" className="enq-next">
                          <Glyph name="users" size={15} weight={2.4} />
                          {nextLine(next, now, zone, locale, t)}
                        </span>,
                      ]),
                  ...(enquiry.erasesOn == null
                    ? []
                    : [
                        <span key="warns" className="enq-warns">
                          <Hourglass />
                          {t('enquiries.erase.warning', {
                            date: shortDay(enquiry.erasesOn, locale),
                          })}
                        </span>,
                      ]),
                ]
              : [<ErasedChip key="erased" />, whoLine]
          }
        />
        <span className="ev-soon enq-when">{when}</span>
        <Chevron />
      </Link>
    </li>
  );
}

/** The total, then a group per tab with its name and count, each in that tab's order; or what found nothing, never the empty tab's line or New enquiry. */
function EnquiryResults({
  results,
  searched,
  onClear,
}: {
  results: EnquirySearchResults;
  searched: string;
  onClear: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="ev-count-row">
        <p className="ev-count" aria-hidden="true">
          {t('enquiries.search.count', { count: results.total })}
        </p>
      </div>
      {results.total === 0 ? (
        <div className="ev-none">
          <h2>{t('enquiries.search.noMatch')}</h2>
          <p className="desk-line">{t('enquiries.search.searched', { search: searched })}</p>
          <div className="ev-none-actions">
            <TextAction label={t('eventsSearch.clearSearch')} onClick={onClear} />
          </div>
        </div>
      ) : (
        <div className="ev-groups">
          {ENQUIRY_STATUSES.filter((status) => results.results[status].length > 0).map((status) => (
            <section key={status} aria-label={t(`enquiries.tabs.${status}`)}>
              <Head title={t(`enquiries.tabs.${status}`)}>
                <span className="ev-group-count">{results.counts[status]}</span>
              </Head>
              <ul className="desk-rows ev-rows">
                {results.results[status].map((enquiry) => (
                  <EnquiryRowLink key={enquiry.id} enquiry={enquiry} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

/** A WAI-ARIA tab list, as Events' is: arrow keys, Home and End move between the three and choose as they go. */
function EnquiryTabs({
  tab,
  counts,
  onPick,
  children,
}: {
  tab: EnquiryStatus;
  counts: Record<EnquiryStatus, number>;
  onPick: (tab: EnquiryStatus) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const keys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = ENQUIRY_STATUSES.indexOf(tab);
    const to = {
      ArrowRight: ENQUIRY_STATUSES[(at + 1) % ENQUIRY_STATUSES.length],
      ArrowLeft: ENQUIRY_STATUSES[(at + ENQUIRY_STATUSES.length - 1) % ENQUIRY_STATUSES.length],
      Home: ENQUIRY_STATUSES[0],
      End: ENQUIRY_STATUSES[ENQUIRY_STATUSES.length - 1],
    }[event.key];

    if (to == null) return;

    event.preventDefault();
    onPick(to);
    list.current?.querySelector<HTMLElement>(`#enq-tab-${to}`)?.focus();
  };

  return (
    <>
      <div
        ref={list}
        className="ev-tabs ev-enq-tabs"
        role="tablist"
        aria-label={t('enquiries.title')}
      >
        {ENQUIRY_STATUSES.map((one) => (
          <button
            key={one}
            id={`enq-tab-${one}`}
            type="button"
            role="tab"
            className="ev-tab"
            aria-selected={one === tab}
            aria-controls={one === tab ? `enq-${one}` : undefined}
            tabIndex={one === tab ? 0 : -1}
            onClick={() => onPick(one)}
            onKeyDown={keys}
          >
            <span className="ev-enq-word">{t(`enquiries.tabs.${one}`)}</span>{' '}
            <span className="ev-tab-count">{counts[one]}</span>
          </button>
        ))}
      </div>
      <div
        id={`enq-${tab}`}
        role="tabpanel"
        aria-labelledby={`enq-tab-${tab}`}
        className="ev-panel"
      >
        {children}
      </div>
    </>
  );
}
