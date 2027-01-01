import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

/** A Messages list that did not load, in the product's own words, in English unless `?locale=` names another language (sc-223494). */
export function NotLoaded({ focus, onAgain }: { focus: string; onAgain: () => void }) {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const lng = narrowLocale(params.get('locale') ?? 'en');

  return (
    <div className="mg-empty" role="alert" lang={lng}>
      <p>{t('eventMessages.loadFailed', { lng })}</p>
      <button type="button" className="desk-text" data-focus={focus} onClick={onAgain}>
        {t('eventMessages.tryAgain', { lng })}
      </button>
    </div>
  );
}
