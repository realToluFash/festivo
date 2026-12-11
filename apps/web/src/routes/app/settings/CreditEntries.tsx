import { ApiError, type CreditLine, type Membership } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { BackRow, DeskPage, TextAction, TitleRow } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { useDeskLayers } from '../../../layers.ts';
import { can, useSession } from '../../../session.ts';
import { Forbidden } from '../Forbidden.tsx';
import { LedgerBones, LedgerRows } from './CreditLines.tsx';
import '../../../components/SettingsParts.css';
import './planAndBilling.css';

const PLAN_AND_BILLING = '/app/settings/plan-and-billing';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'forbidden' }
  | { kind: 'loaded'; timeZone: string; lines: CreditLine[]; next: string | null };

/** Settings › Plan and billing › All credit entries (sc-99054), for billing.read, as the web demo's /demo/settings/plan-and-billing/credits draws it: 50 lines at a time, newest first. */
export function CreditEntries() {
  const { t } = useTranslation();
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!can(session, 'billing.read')) return <Forbidden line={t('planAndBilling.askOwner')} />;

  return <EntriesDesk key={organisation.id} organisation={organisation} />;
}

function EntriesDesk({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const desk = useDeskTop();
  const { layers } = useDeskLayers();
  const locale = dateLocale();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [said, setSaid] = useState('');
  const [firstAdded, setFirstAdded] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;

    return () => {
      live.current = false;
    };
  }, []);

  const read = useCallback(() => {
    api.billingCreditEntries(organisation.id).then(
      (page) => {
        if (live.current) setLoad({ kind: 'loaded', ...page });
      },
      (error: unknown) => {
        if (!live.current) return;
        setLoad({
          kind: error instanceof ApiError && error.status === 403 ? 'forbidden' : 'failed',
        });
      },
    );
  }, [organisation.id]);

  useEffect(read, [read]);

  const last = load.kind === 'loaded' && load.next == null;
  useEffect(() => {
    if (firstAdded == null || !last) return;
    list.current?.querySelectorAll<HTMLElement>('.cl-entry')[firstAdded]?.focus();
  }, [firstAdded, last]);

  if (load.kind === 'forbidden') return <Forbidden line={t('planAndBilling.askOwner')} />;

  const showMore = () => {
    if (busy || load.kind !== 'loaded' || load.next == null) return;
    setBusy(true);
    api.billingCreditEntries(organisation.id, load.next).then(
      (page) => {
        if (!live.current) return;
        setBusy(false);
        setMoreFailed(false);
        setFirstAdded(load.lines.length);
        setLoad({ ...load, lines: [...load.lines, ...page.lines], next: page.next });
        setSaid(t('planAndBilling.entries.moreShown', { count: page.lines.length }));
      },
      () => {
        if (!live.current) return;
        setBusy(false);
        setMoreFailed(true);
      },
    );
  };

  const fromBilling =
    typeof location.state === 'object' &&
    location.state != null &&
    'fromBilling' in location.state &&
    location.state.fromBilling === true;
  const back = () => void (fromBilling ? navigate(-1) : navigate(PLAN_AND_BILLING));

  return (
    <DeskPage layers={layers}>
      <div className="desk-page">
        <div className="desk-column pb">
          <BackRow to={t('planAndBilling.title')} onBack={back} bell={desk.bell} />
          <TitleRow title={t('planAndBilling.entries.all')} underBack />
          <p className="desk-unseen" role="status">
            {said}
          </p>

          {load.kind === 'loading' && (
            <div
              className="desk-loading"
              role="status"
              aria-label={t('planAndBilling.entries.loading')}
            >
              <p className="cl-loading">
                <span className="pending-spinner" aria-hidden="true" />
                {t('planAndBilling.entries.loading')}
              </p>
              <LedgerBones rows={8} />
            </div>
          )}

          {load.kind === 'failed' && (
            <div className="desk-failed" role="alert">
              <h2>{t('planAndBilling.entries.failed')}</h2>
              <p className="desk-line">{t('planAndBilling.failedLine')}</p>
              <TextAction
                label={t('planAndBilling.tryAgain')}
                onClick={() => {
                  setLoad({ kind: 'loading' });
                  read();
                }}
              />
            </div>
          )}

          {load.kind === 'loaded' && load.lines.length === 0 && (
            <p className="desk-line">{t('planAndBilling.entries.none')}</p>
          )}

          {load.kind === 'loaded' && load.lines.length > 0 && (
            <div ref={list} className="desk-block pb-card cl-card">
              <LedgerRows
                lines={load.lines}
                timeZone={load.timeZone}
                locale={locale}
                firstAdded={firstAdded}
              />
              {(load.next != null || moreFailed) && (
                <div className="cl-more">
                  {moreFailed && (
                    <p className="cl-more-failed" role="alert">
                      <Glyph name="alert" size={16} weight={2.2} />
                      {t('planAndBilling.entries.moreFailed')}
                    </p>
                  )}
                  {load.next != null && (
                    <button
                      type="button"
                      className="desk-text"
                      aria-disabled={busy}
                      aria-busy={busy}
                      onClick={showMore}
                    >
                      {t('planAndBilling.entries.showMore')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </DeskPage>
  );
}
