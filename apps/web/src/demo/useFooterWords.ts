import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

/** The composer's footer row in the product's own words, in the shown language or the one `?locale=` names, so the row can be checked at 320 px in every language (sc-159620). */
export function useFooterWords() {
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const asked = params.get('locale');
  const lng =
    asked == null ? narrowLocale(i18n.resolvedLanguage ?? i18n.language) : narrowLocale(asked);

  return {
    lang: lng,
    insert: t('eventMessages.insert', { lng }),
    preview: t('eventMessages.preview', { lng }),
    goesOnTheirPage: t('eventMessages.goesOnTheirPage', { lng }),
    noteHint: t('eventMessages.invite.noteHint', { lng }),
  };
}
