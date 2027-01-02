import type { Lang } from './guest.ts';

interface ByLength {
  one: string;
  many: string;
}

interface DateWords {
  question: ByLength;
  current: ByLength;
  previous: ByLength;
  expecting: string;
  companionOne: string;
  companions: string;
  still: string;
  cant: string;
  closedBy: string;
  closed: string;
  thanks: string;
  /** The button's own words for the answer Try again sends once more (#224963). */
  answered: string;
  unconfirmed: string;
  retry: string;
  movedAgain: ByLength;
  started: string;
}

/** l10n's settled words in the four languages (#219512, and #219515 for one companion). */
export const DATE_WORDS: Record<Lang, DateWords> = {
  en: {
    question: {
      one: 'The date has changed. Can you still come?',
      many: 'The dates have changed. Can you still come?',
    },
    current: { one: 'New date', many: 'New dates' },
    previous: { one: 'Date you agreed to', many: 'Dates you agreed to' },
    expecting: 'We’re still expecting you. Let us know if you can’t come.',
    companionOne: 'Your answer is for you and your companion.',
    companions: 'Your answer is for you and your {{count}} companions.',
    still: 'Still coming',
    cant: 'Can’t come',
    closedBy: 'Answers closed on {{date}}. You can still answer the question about the change.',
    closed: 'Answers are closed. You can still answer the question about the change.',
    thanks: 'Thank you for confirming you can still come.',
    answered: 'You answered “{{answer}}”.',
    unconfirmed:
      'We could not confirm that your answer was saved. Check your connection and try again.',
    retry: 'Try again',
    movedAgain: {
      one: 'The date changed again. Your answer was not saved.',
      many: 'The dates changed again. Your answer was not saved.',
    },
    started: 'The event has started. Your answer was not saved.',
  },
  es: {
    question: {
      one: 'La fecha ha cambiado. ¿Todavía puede venir?',
      many: 'Las fechas han cambiado. ¿Todavía puede venir?',
    },
    current: { one: 'Nueva fecha', many: 'Nuevas fechas' },
    previous: { one: 'Fecha que confirmó', many: 'Fechas que confirmó' },
    expecting: 'Seguimos contando con su asistencia. Avísenos si no puede venir.',
    companionOne: 'Su respuesta se aplica a usted y a su acompañante.',
    companions: 'Su respuesta se aplica a usted y a sus {{count}} acompañantes.',
    still: 'Sí, puedo ir',
    cant: 'No puedo ir',
    closedBy:
      'El plazo para responder terminó el {{date}}. Aún puede responder a la pregunta sobre el cambio.',
    closed:
      'El plazo para responder ha terminado. Aún puede responder a la pregunta sobre el cambio.',
    thanks: 'Gracias por confirmar que puede venir.',
    answered: 'Respondió «{{answer}}».',
    unconfirmed:
      'No hemos podido confirmar que se haya guardado su respuesta. Compruebe la conexión y vuelva a intentarlo.',
    retry: 'Reintentar',
    movedAgain: {
      one: 'La fecha ha vuelto a cambiar. Su respuesta no se ha guardado.',
      many: 'Las fechas han vuelto a cambiar. Su respuesta no se ha guardado.',
    },
    started: 'El evento ya ha empezado. Su respuesta no se ha guardado.',
  },
  fr: {
    question: {
      one: 'La date a changé. Pouvez-vous toujours venir ?',
      many: 'Les dates ont changé. Pouvez-vous toujours venir ?',
    },
    current: { one: 'Nouvelle date', many: 'Nouvelles dates' },
    previous: { one: 'Date que vous aviez acceptée', many: 'Dates que vous aviez acceptées' },
    expecting: 'Votre présence reste confirmée. Dites-le-nous si vous ne pouvez plus venir.',
    companionOne: 'Votre réponse vaut pour vous et la personne qui vous accompagne.',
    companions: 'Votre réponse vaut pour vous et vos {{count}} accompagnants.',
    still: 'Je confirme',
    cant: 'Je ne peux pas venir',
    closedBy:
      'Les réponses sont closes depuis le {{date}}. Vous pouvez encore répondre à la question sur le changement.',
    closed:
      'Les réponses sont closes. Vous pouvez encore répondre à la question sur le changement.',
    thanks: 'Merci d’avoir confirmé votre présence.',
    answered: 'Vous avez répondu «\u00a0{{answer}}\u00a0».',
    unconfirmed:
      'Nous n’avons pas pu vérifier que votre réponse a été enregistrée. Vérifiez votre connexion et réessayez.',
    retry: 'Réessayer',
    movedAgain: {
      one: 'La date a de nouveau changé. Votre réponse n’a pas été enregistrée.',
      many: 'Les dates ont de nouveau changé. Votre réponse n’a pas été enregistrée.',
    },
    started: 'L’évènement a commencé. Votre réponse n’a pas été enregistrée.',
  },
  pt: {
    question: {
      one: 'A data mudou. Ainda pode vir?',
      many: 'As datas mudaram. Ainda pode vir?',
    },
    current: { one: 'Nova data', many: 'Novas datas' },
    previous: { one: 'Data que confirmou', many: 'Datas que confirmou' },
    expecting: 'Continuamos a contar com a sua presença. Avise-nos se não puder vir.',
    companionOne: 'A resposta aplica-se a si e ao seu acompanhante.',
    companions: 'A resposta aplica-se a si e aos seus {{count}} acompanhantes.',
    still: 'Sim, posso ir',
    cant: 'Não posso ir',
    closedBy:
      'Fim do prazo de resposta: {{date}}. Ainda pode responder à pergunta sobre a alteração.',
    closed: 'O prazo de resposta terminou. Ainda pode responder à pergunta sobre a alteração.',
    thanks: 'Agradecemos a confirmação da sua presença.',
    answered: 'Respondeu «{{answer}}».',
    unconfirmed:
      'Não foi possível confirmar que a resposta foi guardada. Verifique a ligação e tente novamente.',
    retry: 'Tentar novamente',
    movedAgain: {
      one: 'A data voltou a mudar. A resposta não foi guardada.',
      many: 'As datas voltaram a mudar. A resposta não foi guardada.',
    },
    started: 'O evento já começou. A resposta não foi guardada.',
  },
};
