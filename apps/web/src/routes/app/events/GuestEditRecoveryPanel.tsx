import { useTranslation } from 'react-i18next';

import { Amber } from './Amber.tsx';

export type Recovery = { at: 'loading' } | { at: 'failed' } | { at: 'recovered'; dropped: boolean };

export function GuestEditRecoveryPanel({
  recovery,
  nothing,
  onRetry,
}: {
  recovery: Recovery;
  nothing: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const failed = recovery.at === 'failed';
  const loading = recovery.at === 'loading';
  const title = loading ? 'loading' : failed ? 'failed' : 'recovered';

  return (
    <Amber
      title={t(`guestList.erasureRecovery.${title}`)}
      focusKey="recovery"
      role={failed ? 'alert' : 'status'}
      busy={loading}
    >
      {failed && (
        <>
          <p className="gs-amber-line">{t('guestList.erasureRecovery.failedLine')}</p>
          <div className="gs-pair">
            <button type="button" className="gs-pill is-secondary" onClick={onRetry}>
              {t('events.retry')}
            </button>
          </div>
        </>
      )}
      {recovery.at === 'recovered' && (
        <>
          <p className="gs-amber-line">
            {t(
              nothing && recovery.dropped
                ? 'guestList.erasureRecovery.nothing'
                : 'guestList.erasureRecovery.recoveredLine',
            )}
          </p>
          {recovery.dropped && !nothing && (
            <p className="gs-amber-line">{t('guestList.erasureRecovery.dropped')}</p>
          )}
        </>
      )}
    </Amber>
  );
}
