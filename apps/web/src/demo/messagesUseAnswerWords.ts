import { MESSAGE_MAXIMUM, narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

type Lang = 'en' | 'es' | 'fr' | 'pt';

interface Words {
  use: string;
  loading: string;
  failed: string;
  over: (count: string) => string;
  gone: string;
  added: string;
}

/** l10n's settled lines (sc-224699), read by `?locale=`; the developer moves them into the catalogue. */
const WORDS: Record<Lang, Words> = {
  en: {
    use: 'Use an answer',
    loading: 'Loading published answers…',
    failed: 'Could not load the published answers. Your draft is still here.',
    over: (count) =>
      `Adding this answer would exceed the ${count}-character limit. Shorten your draft, then choose the answer again.`,
    gone: 'This event no longer has any published answers.',
    added: 'Answer added to your draft. Nothing has been sent.',
  },
  es: {
    use: 'Usar una respuesta',
    loading: 'Cargando las respuestas publicadas…',
    failed: 'No se han podido cargar las respuestas publicadas. Su borrador sigue aquí.',
    over: (count) =>
      `Si añade esta respuesta, superará el límite de ${count} caracteres. Acorte el borrador y vuelva a elegir la respuesta.`,
    gone: 'Este evento ya no tiene respuestas publicadas.',
    added: 'Se ha añadido la respuesta al borrador. No se ha enviado nada.',
  },
  fr: {
    use: 'Utiliser une réponse',
    loading: 'Chargement des réponses publiées…',
    failed: 'Impossible de charger les réponses publiées. Votre brouillon est toujours là.',
    over: (count) =>
      `L’ajout de cette réponse dépasserait la limite de ${count} caractères. Raccourcissez votre brouillon, puis sélectionnez à nouveau cette réponse.`,
    gone: 'Cet événement n’a plus de réponses publiées.',
    added: 'La réponse a été ajoutée à votre brouillon. Rien n’a été envoyé.',
  },
  pt: {
    use: 'Usar uma resposta',
    loading: 'A carregar as respostas publicadas…',
    failed: 'Não foi possível carregar as respostas publicadas. O rascunho continua aqui.',
    over: (count) =>
      `Esta resposta faria o rascunho ultrapassar o limite de ${count} caracteres. Encurte o rascunho e volte a escolhê-la.`,
    gone: 'Este evento já não tem respostas publicadas.',
    added: 'A resposta foi adicionada ao rascunho. Não foi enviado nada.',
  },
};

const NUMBERS = { en: 'en-GB', es: 'es-ES', fr: 'fr-FR', pt: 'pt-PT' } as const;

function shownLang(asked: string | null): Lang {
  const lang = narrowLocale(asked ?? 'en');

  return lang in NUMBERS ? (lang as Lang) : 'en';
}

export function useAnswerWords() {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const lang = shownLang(params.get('locale'));
  const { over, ...words } = WORDS[lang];

  return {
    ...words,
    lang,
    over: over(new Intl.NumberFormat(NUMBERS[lang]).format(MESSAGE_MAXIMUM)),
    tooLong: t('eventMessages.messageTooLong', { lng: lang, count: MESSAGE_MAXIMUM }),
    tryAgain: t('eventMessages.tryAgain', { lng: lang }),
  };
}
