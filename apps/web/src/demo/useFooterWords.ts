import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { leftOutWords } from '../routes/app/events/messagesArea.ts';

import { type LeftOut, leftOutLine } from './guestsRemind.ts';
import { CHW } from './messagesChoose.ts';
import { countFailedLine } from './messagesCount.ts';
import { PW } from './messagesPreviewWords.ts';
import { MW } from './messagesWords.ts';

/** The composer's footer row, the Preview's footer, the Invitation note's header, send's name and the reminder's left-out line above the footer, in the product's own words when `?locale=` names a language (the footer and header in the product's English otherwise, the line in the demo's), so they can be checked at 320 px in every language (sc-159620, sc-162682, sc-166736, sc-171684), the scheduled edit's Change when and Save included (sc-175598). */
export function useFooterWords() {
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const asked = params.get('locale');
  const lng = asked == null ? 'en' : narrowLocale(asked);

  return {
    lang: lng,
    insert: t('eventMessages.insert', { lng }),
    preview: t('eventMessages.preview', { lng }),
    edit: t('eventMessages.edit', { lng }),
    previewOn: t('eventMessages.previewOn', { lng }),
    send: t('eventMessages.send', { lng }),
    goesOnTheirPage: t('eventMessages.goesOnTheirPage', { lng }),
    changeWhen: t('eventMessages.changeWhen', { lng }),
    save: t('eventMessages.save', { lng }),
    noteHint: t('eventMessages.invite.noteHint', { lng }),
    noteForGuests: t('eventMessages.invite.noteForGuests', { lng }),
    guestListFailed: t('eventMessages.guestListFailed', { lng }),
    optional: t('eventMessages.optional', { lng }),
    tryAgain: t('eventMessages.tryAgain', { lng }),
    countFailed: countFailedLine(lng) ?? '',
    loadingNumbers: t('eventMessages.loadingNumbers', { lng }),
    nobodyToPreview:
      asked == null ? PW.nobodyToPreview : t('eventMessages.nobodyToPreview', { lng }),
    soirelysOwn: asked == null ? MW.soirelysOwn : t('eventMessages.invite.soirelysOwn', { lng }),
    leftOutChange: asked == null ? CHW.change : t('eventMessages.leftOutChange', { lng }),
    leftOut: ({ replied, notInvited }: LeftOut): string | null => {
      if (asked == null) return leftOutLine({ replied, notInvited });

      return leftOutWords(i18n.getFixedT(lng), { replied, notInvited });
    },
  };
}
