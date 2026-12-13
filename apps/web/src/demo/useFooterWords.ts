import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

/** The composer's footer row in the product's own words, in English unless `?locale=` names another language, so the row and the Invitation note's header can be checked at 320 px in every language (sc-159620, sc-162682). */
export function useFooterWords() {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const asked = params.get('locale');
  const lng = asked == null ? 'en' : narrowLocale(asked);

  return {
    lang: lng,
    insert: t('eventMessages.insert', { lng }),
    preview: t('eventMessages.preview', { lng }),
    goesOnTheirPage: t('eventMessages.goesOnTheirPage', { lng }),
    noteHint: t('eventMessages.invite.noteHint', { lng }),
    noteForGuests: t('eventMessages.invite.noteForGuests', { lng }),
    optional: t('eventMessages.optional', { lng }),
  };
}
