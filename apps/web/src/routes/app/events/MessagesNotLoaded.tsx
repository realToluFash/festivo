import { useTranslation } from 'react-i18next';

/** A Messages list that did not load. `lng` is for the demo, which shows a language other than the reader's. */
export function NotLoaded({
  focus,
  lng,
  onAgain,
}: {
  focus: string;
  lng?: string;
  onAgain: () => void;
}) {
  const { t } = useTranslation();
  const spoken = lng == null ? {} : { lng };

  return (
    <div className="mg-empty" role="alert" lang={lng}>
      <p>{t('eventMessages.loadFailed', spoken)}</p>
      <button type="button" className="desk-text" data-focus={focus} onClick={onAgain}>
        {t('eventMessages.tryAgain', spoken)}
      </button>
    </div>
  );
}
