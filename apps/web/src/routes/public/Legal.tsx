import { isSupported, narrowLocale } from '@soirely/domain';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { AuthPage } from '../../components/AuthPage.tsx';
import { showLanguage } from '../../i18n/index.ts';
import './legal.css';

export type LegalDoc = 'terms' | 'privacy';

/** /terms and /privacy (sc-150305): open to anybody, and until Soirely's document is published (sc-28982), one line saying so. */
export function Legal({ doc }: { doc: LegalDoc }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const asked = params.get('lang');

  useEffect(() => {
    if (!isSupported(asked)) return;
    void showLanguage(narrowLocale(asked));

    return () => void showLanguage(null);
  }, [asked]);

  return (
    <AuthPage bare>
      <article className="legal-column">
        <div className="legal-heading">
          <h1>{t(`legal.${doc}`)}</h1>
          <p className="legal-unpublished">{t(`legal.${doc}Unpublished`)}</p>
        </div>
      </article>
    </AuthPage>
  );
}
