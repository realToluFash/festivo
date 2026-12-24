import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { InviteGuestListFailure } from './InviteGuestListFailure.tsx';

export interface SendCheckAt {
  at: 'known' | 'checking' | 'failed';
  /** Which check this is, so each one is announced once. */
  id: number;
}

/** Where the check before a send stands: its status stays mounted so each check is announced. */
export function SendCheckStatus({
  id,
  check,
  lang,
  onRetry,
}: {
  id: string;
  check: SendCheckAt;
  /** The demo's `?locale=`; the page's own language without it. */
  lang?: string | undefined;
  onRetry: (hadFocus: boolean) => void;
}) {
  const { t } = useTranslation();
  const words = lang == null ? {} : { lng: lang };
  const part = useRef<HTMLDivElement>(null);

  /** As much of the card as fits, its actions first, and never at the cost of what has the focus. */
  useLayoutEffect(() => {
    const card = part.current?.closest('.mg-check');
    const focused = document.activeElement;

    card?.scrollIntoView?.({ block: 'end' });
    if (card?.contains(focused) === true) focused?.scrollIntoView?.({ block: 'nearest' });
  }, [check.id, check.at]);

  return (
    <div
      ref={part}
      id={id}
      className={check.at === 'known' ? 'mg-recheck is-empty' : 'mg-recheck'}
      lang={lang}
    >
      <div role="status">
        {check.at === 'checking' && (
          <p key={check.id} className="mg-recheck-line">
            <span className="pending-spinner desk-turning" aria-hidden="true" />
            {t('status.checking', words)}
          </p>
        )}
      </div>
      {check.at === 'failed' && (
        <InviteGuestListFailure
          message={t('eventMessages.followUpCheckFailed', words)}
          retryLabel={t('eventMessages.tryAgain', words)}
          checking={false}
          onRetry={() => onRetry(part.current?.contains(document.activeElement) === true)}
        />
      )}
    </div>
  );
}
