import {
  ApiError,
  type CoveredRecord,
  type TheirDataPage,
  type TheirStart,
  asTheirDataPage,
} from '@soirely/api-client';
import { useCallback, useEffect, useEffectEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { PageLoading, StatusLine, Turning } from '../../../components/DataControlParts.tsx';
import { Ask, Head, Note, RowWords, Tag, TextAction } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { meshFor } from '../../../mesh.ts';
import { saveArchive } from './exportAllData.ts';
import { THEIR_POLL_MS, coveredLine, coversLine, erasedName, isTurning } from './theirData.ts';
import './theirData.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; page: TheirDataPage };

/** The covered set changed since it was shown: on the details, or inside the erase question. */
type Changed = 'export' | 'erase' | null;

/** Their data (sc-30193): every record a guest's request covers, and Export their data and Erase from every event, as the web demo's /demo/guests?state=guest&data=covered draws them. */
export function TheirData({
  organisationId,
  organisation,
  start,
  initial,
  level = 2,
  onErased,
}: {
  organisationId: string;
  organisation: string;
  start: TheirStart;
  /** The answer a find already holds, so it is not asked twice. */
  initial?: TheirDataPage;
  level?: 2 | 3;
  /** The erasure has run: the start's own page reads `erased`. */
  onErased: (page: TheirDataPage) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [load, setLoad] = useState<Load>(
    initial == null ? { kind: 'loading' } : { kind: 'loaded', page: initial },
  );
  const [attempt, setAttempt] = useState(initial == null ? 0 : -1);
  const [changed, setChanged] = useState<Changed>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const startKey = JSON.stringify(start);
  const reload = useCallback(() => setAttempt((n) => (n < 0 ? 1 : n + 1)), []);
  const erased = useEffectEvent((page: TheirDataPage) => onErased(page));

  useEffect(() => {
    if (attempt < 0) return;
    let current = true;

    api.theirData(organisationId, JSON.parse(startKey) as TheirStart).then(
      (page) => {
        if (!current) return;
        // Once erased, the address or number a find started from matches nobody.
        setLoad((before) =>
          before.kind === 'loaded' && before.page.erasing && page.records.length === 0
            ? {
                kind: 'loaded',
                page: { ...before.page, erasing: false, erased: true, erasedAt: page.erasedAt },
              }
            : { kind: 'loaded', page },
        );
      },
      () => {
        if (current) setLoad((before) => (before.kind === 'loaded' ? before : { kind: 'failed' }));
      },
    );

    return () => {
      current = false;
    };
  }, [organisationId, startKey, attempt]);

  const page = load.kind === 'loaded' ? load.page : null;
  const turning = page != null && isTurning(page);

  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(reload, THEIR_POLL_MS);

    return () => clearTimeout(timer);
  }, [turning, load, reload]);

  useEffect(() => {
    if (page?.erased === true) erased(page);
  }, [page]);

  if (load.kind === 'loading') return <PageLoading words={t('theirData.loading')} />;
  // Quiet, not an alert: it sits at the foot of a guest's details, under whatever went on above it.
  if (load.kind === 'failed')
    return (
      <div className="desk-after">
        <Note>{t('theirData.loadFailed')}</Note>
        <TextAction label={t('dataControl.tryAgain')} onClick={reload} />
      </div>
    );
  if (load.page.erased) return null;

  const shown = load.page;
  const ids = shown.records.map((one) => one.id);

  /** A refusal that carries the current set shows it; any other reads the page again. */
  const refused = (error: unknown, where: Exclude<Changed, null>): void => {
    const now =
      error instanceof ApiError && error.is('covered_records_changed')
        ? asTheirDataPage(error.problem.page)
        : null;

    if (now == null) {
      if (where === 'erase') setAsking(false);
      reload();

      return;
    }
    setLoad({ kind: 'loaded', page: now });
    setChanged(where);
  };

  async function ask(): Promise<void> {
    setBusy(true);

    try {
      setLoad({ kind: 'loaded', page: await api.askTheirExport(organisationId, start, ids) });
      setChanged(null);
    } catch (error) {
      refused(error, 'export');
    } finally {
      setBusy(false);
    }
  }

  async function download(exportId: string): Promise<void> {
    setBusy(true);

    try {
      saveArchive(await api.downloadTheirExport(organisationId, exportId));
    } catch {
      // Used or ended since the page loaded: reading it again shows which.
    } finally {
      setBusy(false);
      reload();
    }
  }

  async function erase(): Promise<void> {
    setBusy(true);

    try {
      setLoad({ kind: 'loaded', page: await api.eraseTheirData(organisationId, start, ids) });
      setChanged(null);
      setAsking(false);
    } catch (error) {
      refused(error, 'erase');
    } finally {
      setBusy(false);
    }
  }

  const exported = shown.export;
  const first =
    exported?.state === 'preparing' ? (
      <Turning words={t('theirData.preparing')} />
    ) : exported?.state === 'ready' ? (
      <div className="desk-after">
        <Note>{t('theirData.ready', { when: exported.expires ?? '' })}</Note>
        <TextAction
          label={t('theirData.download')}
          checking={busy}
          onClick={() => void download(exported.id)}
        />
      </div>
    ) : exported?.state === 'failed' ? (
      <div className="desk-after" role="alert">
        <Note>{t('theirData.failed')}</Note>
        <TextAction label={t('theirData.tryAgain')} checking={busy} onClick={() => void ask()} />
      </div>
    ) : (
      <div className="desk-after">
        {(exported?.state === 'used' || exported?.state === 'expired') && (
          <Note>{t('theirData.linkUsed')}</Note>
        )}
        <TextAction label={t('theirData.export')} checking={busy} onClick={() => void ask()} />
      </div>
    );

  return (
    <section className="desk-block dc-their" aria-labelledby={`${id}-heading`}>
      <Head level={level} title={<span id={`${id}-heading`}>{t('theirData.heading')}</span>} />
      {changed === 'export' && (
        <StatusLine kind="refused" alert>
          {t('theirData.changed')}
        </StatusLine>
      )}
      <Note>{coversLine(t, shown, organisation)}</Note>
      <CoveredRows records={shown.records} />
      <Note>{t('theirData.notTheirs')}</Note>
      {shown.erasing ? (
        <Turning words={t('theirData.erasing')} />
      ) : (
        <div className="dc-their-actions">
          {first}
          <button
            type="button"
            className="desk-text is-red"
            onClick={() => {
              setChanged(null);
              setAsking(true);
            }}
          >
            {t('theirData.erase')}
          </button>
        </div>
      )}
      {asking && (
        <Ask
          title={t('theirData.eraseTitle', { name: erasedName(t, shown) })}
          line={t('theirData.goes')}
          keep={t('theirData.keep')}
          go={t('theirData.eraseVerb')}
          busy={busy ? t('theirData.eraseVerb') : undefined}
          onKeep={() => {
            setAsking(false);
            setChanged(null);
          }}
          onGo={() => void erase()}
        >
          <div className="dc-erase">
            <p>{t('theirData.stays')}</p>
            {changed === 'erase' && (
              <StatusLine kind="refused">{t('theirData.changed')}</StatusLine>
            )}
            <CoveredRows records={shown.records} compact />
            <p className="dc-erase-undone">{t('theirData.undone')}</p>
          </div>
        </Ask>
      )}
    </section>
  );
}

function CoveredRows({
  records,
  compact = false,
}: {
  records: readonly CoveredRecord[];
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <ul className={compact ? 'desk-rows dc-covered is-compact' : 'desk-rows dc-covered'}>
      {records.map((one) => (
        <li key={one.id} className={one.companionOf == null ? 'desk-row' : 'desk-row dc-companion'}>
          {one.companionOf == null && (
            <span
              className={`dc-event-tile today-cover is-${meshFor(one.eventId)}`}
              aria-hidden="true"
            />
          )}
          <RowWords
            title={one.name ?? t('theirData.erasedGuest')}
            tag={one.deletedEvent && <Tag kind="ended" word={t('theirData.deletedEvent')} />}
            lines={[coveredLine(t, one, locale)]}
          />
        </li>
      ))}
    </ul>
  );
}
