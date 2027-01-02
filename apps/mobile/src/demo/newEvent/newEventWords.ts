import { FORM_WORDS, formSays } from '../addGuest/guestFormWords.ts';
import { type Language, type Speech, speechIn } from '../replyBy/replyByWords.ts';

/** The page's speech, with what every form says of required fields left empty. */
export function newEventSpeech(language: Language): Speech {
  const speech = speechIn(language);
  if (!speech.i18n.exists('form.alsoFix'))
    speech.i18n.addResourceBundle(language, 'translation', { form: FORM_WORDS[language] }, true);

  return speech;
}

export const formSaid = (
  { t }: Speech,
  key: Parameters<typeof formSays>[1],
  values: Record<string, unknown>,
): string => formSays((name, given = {}) => t(name, given), key, values);
