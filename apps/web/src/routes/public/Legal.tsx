import { isSupported, narrowLocale } from '@soirely/domain';
import { useEffect, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { AuthPage } from '../../components/AuthPage.tsx';
import { showLanguage } from '../../i18n/index.ts';
import { restoreSession, useSessionState } from '../../session.ts';
import './legal.css';

export type LegalDoc = 'terms' | 'privacy' | 'refund';

/** /terms and /privacy (sc-150305), and /refund-policy (sc-201508): open to anybody, and until the owner approves Soirely's document (sc-28982, sc-127742), one line saying so. */
export function Legal({ doc }: { doc: LegalDoc }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const asked = params.get('lang');
  const shown = isSupported(asked) ? narrowLocale(asked) : undefined;
  const signedIn = useSessionState().status === 'signedIn';

  useLayoutEffect(() => {
    void restoreSession();
  }, []);

  useEffect(() => {
    if (shown === undefined) return;
    void showLanguage(shown);

    return () => void showLanguage(null);
  }, [shown]);

  useEffect(() => {
    if (shown !== undefined && signedIn) void showLanguage(shown);
  }, [shown, signedIn]);

  return (
    <AuthPage bare refund lang={shown}>
      <article className="legal-column">
        <div className="legal-heading">
          <h1>{t(`legal.${doc}`)}</h1>
          <p className="legal-unpublished">{t(`legal.${doc}Unpublished`)}</p>
        </div>
      </article>
    </AuthPage>
  );
}
