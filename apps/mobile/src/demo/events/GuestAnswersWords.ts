/** sc-224230, worded by l10n in sc-224699, which adds them to the catalogues. Spanish `role` is its settled line, ahead of `orgGeneral.refused`. */
interface Words {
  title: string;
  count: (count: number, max: number) => string;
  empty: string;
  add: string;
  edit: string;
  remove: string;
  removeAsks: string;
  editOne: (question: string) => string;
  removeOne: (question: string) => string;
  full: (max: number) => string;
  chooseOne: string;
  backToDraft: string;
  removeTitle: string;
  removeLine: string;
  editTitle: string;
  show: string;
  showTitle: string;
  question: string;
  answer: string;
  notice: string;
  blankQuestion: string;
  blankAnswer: string;
  longQuestion: (max: number) => string;
  longAnswer: (max: number) => string;
  refused: string;
  lost: string;
  role: string;
  removeRole: string;
  removeRefused: string;
  removeLost: string;
  saved: string;
  removed: string;
  loading: string;
  failed: string;
  save: string;
  saving: string;
  done: string;
  cancel: string;
  close: string;
  tryAgain: string;
  removing: string;
}

export const GA_WORDS = {
  en: {
    title: 'Questions and answers',
    count: (count: number, max: number) => `${count} of ${max}`,
    empty: 'Answer a question once so every guest can see it.',
    add: 'Add a question',
    edit: 'Edit',
    remove: 'Remove',
    removeAsks: 'Remove…',
    editOne: (question: string) => `Edit: ${question}`,
    removeOne: (question: string) => `Remove: ${question}`,
    full: (max: number) => `An event can have up to ${max} questions. Remove one to add another.`,
    chooseOne: 'Choose one to remove',
    backToDraft: 'Back to the draft',
    removeTitle: 'Remove this question and answer?',
    removeLine: 'Guests will no longer see them on their page.',
    editTitle: 'Edit question',
    show: 'Show this to every guest…',
    showTitle: 'Show this to every guest',
    question: 'Question',
    answer: 'Answer',
    notice:
      'The question and answer will appear on each guest’s page, including for guests you invite later. No message is sent.',
    blankQuestion: 'Write the question.',
    blankAnswer: 'Write the answer.',
    longQuestion: (max: number) => `Shorten the question to ${max} characters or fewer.`,
    longAnswer: (max: number) => `Shorten the answer to ${max} characters or fewer.`,
    refused: 'Your changes were not saved. Your text is still here. Try again.',
    lost: 'We could not confirm the save. Guests may already see your changes. Try again to check.',
    role: 'Nothing was saved. Your role does not include the permission this needs.',
    removeRole: 'Nothing was changed. Your role does not include the permission this needs.',
    removeRefused: 'The question and answer are still visible to guests. Try removing them again.',
    removeLost:
      'We could not confirm the removal. Guests may still see the question and answer. Try again to check.',
    saved: 'Saved. Every guest can see the question and answer on their page.',
    removed: 'The question and answer were removed from the guests’ page.',
    loading: 'Loading questions and answers…',
    failed: 'Could not load the questions and answers. Check your connection and try again.',
    save: 'Save',
    saving: 'Saving…',
    done: 'Done',
    cancel: 'Cancel',
    close: 'Close',
    tryAgain: 'Try again',
    removing: 'Removing…',
  },
  es: {
    title: 'Preguntas y respuestas',
    count: (count: number, max: number) => `${count} de ${max}`,
    empty: 'Responda una sola vez y todos los invitados podrán leer la respuesta.',
    add: 'Añadir una pregunta',
    edit: 'Editar',
    remove: 'Quitar',
    removeAsks: 'Quitar…',
    editOne: (question: string) => `Editar: ${question}`,
    removeOne: (question: string) => `Quitar: ${question}`,
    full: (max: number) =>
      `Puede añadir hasta ${max} preguntas por evento. Quite una para añadir otra.`,
    chooseOne: 'Elegir cuál quitar',
    backToDraft: 'Volver al borrador',
    removeTitle: '¿Quitar esta pregunta y su respuesta?',
    removeLine: 'Los invitados dejarán de verlas en su página.',
    editTitle: 'Editar la pregunta',
    show: 'Mostrar a todos los invitados…',
    showTitle: 'Mostrar a todos los invitados',
    question: 'Pregunta',
    answer: 'Respuesta',
    notice:
      'La pregunta y la respuesta aparecerán en la página de cada invitado, incluidos los que invite más adelante. No se enviará ningún mensaje.',
    blankQuestion: 'Escriba la pregunta.',
    blankAnswer: 'Escriba la respuesta.',
    longQuestion: (max: number) => `Acorte la pregunta a ${max} caracteres como máximo.`,
    longAnswer: (max: number) => `Acorte la respuesta a ${max} caracteres como máximo.`,
    refused:
      'No se han guardado los cambios. El texto sigue en el formulario. Vuelva a intentarlo.',
    lost: 'No hemos podido confirmar que se hayan guardado los cambios. Es posible que los invitados ya los vean. Vuelva a intentarlo para comprobarlo.',
    role: 'No se ha guardado nada. Su rol no incluye el permiso necesario.',
    removeRole: 'No se ha cambiado nada. Su rol no incluye el permiso necesario.',
    removeRefused:
      'Los invitados aún pueden ver la pregunta y la respuesta. Vuelva a intentar quitarlas.',
    removeLost:
      'No se ha podido confirmar la retirada. Puede que los invitados aún vean la pregunta y la respuesta. Vuelva a intentarlo para comprobarlo.',
    saved: 'La pregunta y la respuesta ya aparecen en la página de cada invitado.',
    removed: 'La pregunta y la respuesta ya no aparecen en la página de los invitados.',
    loading: 'Cargando las preguntas y respuestas…',
    failed:
      'No se han podido cargar las preguntas y respuestas. Compruebe su conexión y vuelva a intentarlo.',
    save: 'Guardar',
    saving: 'Guardando…',
    done: 'Listo',
    cancel: 'Cancelar',
    close: 'Cerrar',
    tryAgain: 'Reintentar',
    removing: 'Quitando…',
  },
  fr: {
    title: 'Questions et réponses',
    count: (count: number, max: number) => `${count} sur ${max}`,
    empty:
      'Répondez une seule fois à une question pour que tous les invités puissent lire la réponse.',
    add: 'Ajouter une question',
    edit: 'Modifier',
    remove: 'Retirer',
    removeAsks: 'Retirer…',
    editOne: (question: string) => `Modifier\u00a0: ${question}`,
    removeOne: (question: string) => `Retirer\u00a0: ${question}`,
    full: (max: number) =>
      `Un événement peut compter jusqu’à ${max} questions. Retirez-en une pour en ajouter une autre.`,
    chooseOne: 'Choisir laquelle retirer',
    backToDraft: 'Retour au brouillon',
    removeTitle: 'Retirer cette question et sa réponse ?',
    removeLine: 'Les invités ne les verront plus sur leur page.',
    editTitle: 'Modifier la question',
    show: 'Montrer à tous les invités…',
    showTitle: 'Montrer à tous les invités',
    question: 'Question',
    answer: 'Réponse',
    notice:
      'La question et la réponse s’afficheront sur la page de chaque invité, y compris sur celle des personnes que vous inviterez plus tard. Aucun message ne sera envoyé.',
    blankQuestion: 'Saisissez la question.',
    blankAnswer: 'Saisissez la réponse.',
    longQuestion: (max: number) => `Raccourcissez la question à ${max} caractères maximum.`,
    longAnswer: (max: number) => `Raccourcissez la réponse à ${max} caractères maximum.`,
    refused:
      'Vos modifications n’ont pas été enregistrées. Votre texte est toujours dans le formulaire. Réessayez.',
    lost: 'Nous n’avons pas pu confirmer l’enregistrement. Les invités voient peut-être déjà vos modifications. Réessayez pour vérifier.',
    role: 'Rien n’a été enregistré. Votre rôle n’inclut pas l’autorisation nécessaire.',
    removeRole: 'Rien n’a été modifié. Votre rôle n’inclut pas l’autorisation nécessaire.',
    removeRefused:
      'La question et la réponse sont toujours visibles sur la page des invités. Réessayez de les retirer.',
    removeLost:
      'Nous n’avons pas pu confirmer le retrait. La question et la réponse sont peut-être encore visibles pour les invités. Réessayez pour vérifier.',
    saved: 'La question et la réponse sont maintenant sur la page de chaque invité.',
    removed: 'La question et la réponse ont été retirées de la page des invités.',
    loading: 'Chargement des questions et réponses…',
    failed:
      'Les questions et réponses n’ont pas pu être chargées. Vérifiez votre connexion et réessayez.',
    save: 'Enregistrer',
    saving: 'Enregistrement…',
    done: 'Terminé',
    cancel: 'Annuler',
    close: 'Fermer',
    tryAgain: 'Réessayer',
    removing: 'Retrait en cours…',
  },
  pt: {
    title: 'Perguntas e respostas',
    count: (count: number, max: number) => `${count} de ${max}`,
    empty: 'Responda uma só vez para que todos os convidados possam ler a resposta.',
    add: 'Adicionar uma pergunta',
    edit: 'Editar',
    remove: 'Remover',
    removeAsks: 'Remover…',
    editOne: (question: string) => `Editar: ${question}`,
    removeOne: (question: string) => `Remover: ${question}`,
    full: (max: number) =>
      `Pode adicionar até ${max} perguntas por evento. Remova uma para adicionar outra.`,
    chooseOne: 'Escolher qual remover',
    backToDraft: 'Voltar ao rascunho',
    removeTitle: 'Remover esta pergunta e a respetiva resposta?',
    removeLine: 'A pergunta e a resposta deixam de aparecer na página de cada convidado.',
    editTitle: 'Editar a pergunta',
    show: 'Mostrar a todos os convidados…',
    showTitle: 'Mostrar a todos os convidados',
    question: 'Pergunta',
    answer: 'Resposta',
    notice:
      'Cada convidado pode ler a pergunta e a resposta na sua página, mesmo que receba o convite mais tarde. Não será enviada nenhuma mensagem.',
    blankQuestion: 'Escreva a pergunta.',
    blankAnswer: 'Escreva a resposta.',
    longQuestion: (max: number) => `Encurte a pergunta para um máximo de ${max} caracteres.`,
    longAnswer: (max: number) => `Encurte a resposta para um máximo de ${max} caracteres.`,
    refused: 'As alterações não foram guardadas. O texto continua no formulário. Tente novamente.',
    lost: 'Não foi possível confirmar se as alterações foram guardadas. Podem já estar visíveis para os convidados. Tente novamente para verificar.',
    role: 'Nada foi guardado. A sua função não inclui a permissão necessária para isto.',
    removeRole: 'Nada foi alterado. A sua função não inclui a permissão necessária.',
    removeRefused:
      'A pergunta e a resposta continuam visíveis para os convidados. Tente removê-las novamente.',
    removeLost:
      'Não foi possível confirmar a remoção. A pergunta e a resposta podem continuar visíveis para os convidados. Tente novamente para verificar.',
    saved: 'A pergunta e a resposta já estão na página de cada convidado.',
    removed: 'A pergunta e a resposta foram removidas da página dos convidados.',
    loading: 'A carregar as perguntas e respostas…',
    failed:
      'Não foi possível carregar as perguntas e respostas. Verifique a ligação e tente novamente.',
    save: 'Guardar',
    saving: 'A guardar…',
    done: 'Concluído',
    cancel: 'Cancelar',
    close: 'Fechar',
    tryAgain: 'Tentar novamente',
    removing: 'A remover…',
  },
} satisfies Record<string, Words>;

/** In the language the screen is in, English for any other. */
export function wordsIn(language: string | undefined): Words {
  const key = (language ?? 'en').slice(0, 2);

  return Object.hasOwn(GA_WORDS, key) ? GA_WORDS[key as keyof typeof GA_WORDS] : GA_WORDS.en;
}

export const GOOD_TO_KNOW = {
  en: 'Good to know',
  es: 'A tener en cuenta',
  fr: 'Bon à savoir',
  pt: 'A ter em conta',
};
