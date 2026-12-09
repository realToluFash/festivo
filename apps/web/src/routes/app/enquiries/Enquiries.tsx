import {
  ENQUIRY_STATUSES,
  type EnquiryList,
  type EnquiryRow,
  type EnquiryStatus,
  type Membership,
} from '@soirely/api-client';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { EventsLoading } from '../../../components/EventsList.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { Chevron, RowWords } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { keepsWhatLoaded, useOffline } from '../../../offline.ts';
import { useServerNow } from '../../../serverNow.ts';
import { useSession } from '../../../session.ts';
import { Toast } from '../../../components/Toast.tsx';
import { ErasedChip, Hourglass, type ListPlace, deletedOf } from './EnquiryErase.tsx';
import {
  NEW,
  changedWords,
  enquiryPath,
  erasedTitle,
  hasEnquiries,
  shortDay,
  whatLine,
} from './enquiryWords.ts';
import './enquiries.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; list: EnquiryList };

/** Enquiries (sc-31226): Open, Won and Lost with their counts, Open by last change; an Owner or an Admin may narrow it to their own. */
export function Enquiries() {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!hasEnquiries(organisation)) return <Navigate to="/app/events" replace />;

  return <EnquiriesOf key={organisation.id} organisation={organisation} />;
}

function EnquiriesOf({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const location = useLocation();
  const navigate = useNavigate();
  const [deleted, setDeleted] = useState(() => deletedOf(location.state));
  const [tab, setTab] = useState<EnquiryStatus>(deleted?.tab ?? 'open');
  const [mine, setMine] = useState(deleted?.mine ?? false);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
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
    if (deletedOf(location.state) == null) return;
    void navigate({ pathname: location.pathname }, { replace: true, state: null });
  }, [location, navigate]);

  const list = load.kind === 'loaded' ? load.list : null;
  const manages = list?.may.assign === true;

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
        {manages && (
          <div className="ev-search-row">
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
          </div>
        )}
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
                <EnquiryRowLink key={enquiry.id} enquiry={enquiry} place={{ tab, mine }} />
              ))}
            </ul>
          )}
        </EnquiryTabs>
      </>
    );
  };

  return (
    <div className="desk ev desk-page">
      <div className="ev-column">
        {top}
        {body()}
      </div>
      {deleted != null && (
        <Toast words={t('enquiries.erase.deleted')} onClose={() => setDeleted(null)} />
      )}
    </div>
  );
}

function EnquiryRowLink({ enquiry, place }: { enquiry: EnquiryRow; place: ListPlace }) {
  const { t } = useTranslation();
  const now = useServerNow();
  const locale = dateLocale();
  const typeWord = (type: string) => t(`eventTypes.${type}`);
  const who = enquiry.assignedTo?.name ?? t('enquiries.notAssigned');
  const when = changedWords(enquiry.changedAt, now, locale);
  const whoLine = (
    <span key="who">
      {who}
      <span className="enq-when-inline"> · {when}</span>
    </span>
  );

  return (
    <li>
      <Link
        className="desk-row ev-row enq-row"
        to={enquiryPath(enquiry.id)}
        state={{ from: place }}
      >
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
      <div ref={list} className="ev-tabs" role="tablist" aria-label={t('enquiries.title')}>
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
            {one === tab && <Glyph name="tick" size={14} weight={2.6} />}
            {t(`enquiries.tabs.${one}`)} <span className="ev-tab-count">{counts[one]}</span>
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
