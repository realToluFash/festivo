import { useTranslation } from 'react-i18next';

import { Amber } from './Amber.tsx';

export type RefreshState = 'loading' | 'failed';

export function GuestEditRefreshPanel({
  at,
  erased = false,
  onRetry,
}: {
  at: RefreshState | null;
  erased?: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const loading = erased ? 'guestList.erasureRecovery.loading' : 'guestList.staleRefresh.loading';

  return (
    <>
      {/* A busy status defers announcements, so announce the stale refresh from outside it. */}
      <span className="visually-hidden" aria-live="polite" aria-atomic="true">
        {!erased && at === 'loading' && t(loading)}
      </span>
      {at != null && (
        <Amber
          title={t(at === 'loading' ? loading : 'guestList.erasureRecovery.failed')}
          focusKey={erased ? 'recovery' : 'refresh'}
          role={at === 'loading' ? 'status' : 'alert'}
          busy={at === 'loading'}
        >
          {at === 'failed' && (
            <>
              <p className="gs-amber-line">
                {t(
                  erased
                    ? 'guestList.erasureRecovery.failedLine'
                    : 'guestList.staleRefresh.failedLine',
                )}
              </p>
              <div className="gs-pair">
                <button type="button" className="gs-pill is-secondary" onClick={onRetry}>
                  {t('events.retry')}
                </button>
              </div>
            </>
          )}
        </Amber>
      )}
    </>
  );
}

export function GuestEditRecoveryPanel({
  dropped,
  nothing,
}: {
  dropped: boolean;
  nothing: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Amber title={t('guestList.erasureRecovery.recovered')} focusKey="recovery" role="status">
      <p className="gs-amber-line">
        {t(
          nothing && dropped
            ? 'guestList.erasureRecovery.nothing'
            : 'guestList.erasureRecovery.recoveredLine',
        )}
      </p>
      {dropped && !nothing && (
        <p className="gs-amber-line">{t('guestList.erasureRecovery.dropped')}</p>
      )}
    </Amber>
  );
}
