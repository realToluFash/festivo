const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;

export type Language = (typeof LANGUAGES)[number];

export const languageOf = (raw: string | undefined): Language =>
  LANGUAGES.find((language) => language === raw) ?? 'en';

export const LOCALE: Record<Language, string> = { en: 'en-GB', es: 'es', fr: 'fr', pt: 'pt' };

/** Settled on sc-203599 (Correct times recovery copy) and sc-190515 (the unconfirmed notice, the failed load and the leave ask). */
export const RECOVERY_WORDS = {
  en: {
    unconfirmed: 'Could not confirm whether the correction was saved. Your changes are still here.',
    check: 'Check saved times',
    checking: 'Checking whether the correction was saved…',
    unavailable: 'Could not check the correction. You can check again.',
    saved: 'The correction was saved.',
    refused: 'The correction was not saved.',
    changed: 'The shift has changed. Review the latest times before making another correction.',
    submitted: 'Submitted times',
    latest: 'Latest times',
    loadFailed: 'Could not load the latest version.',
    leaveTitle: 'Leave this correction?',
    leaveLine: 'Your correction may already be saved. Leaving clears the draft here.',
    stay: 'Stay',
    leave: 'Leave',
  },
  es: {
    unconfirmed:
      'No se ha podido confirmar si se ha guardado la corrección. Sus cambios siguen aquí.',
    check: 'Comprobar horas guardadas',
    checking: 'Comprobando si se ha guardado la corrección…',
    unavailable: 'No se ha podido comprobar la corrección. Puede volver a comprobarla.',
    saved: 'Se ha guardado la corrección.',
    refused: 'No se ha guardado la corrección.',
    changed: 'El turno ha cambiado. Revise las horas actualizadas antes de hacer otra corrección.',
    submitted: 'Horas enviadas',
    latest: 'Horas actualizadas',
    loadFailed: 'No se ha podido cargar la última versión.',
    leaveTitle: '¿Salir de la corrección?',
    leaveLine:
      'Es posible que la corrección ya se haya guardado. Si sale, se eliminará el borrador de esta pantalla.',
    stay: 'No salir',
    leave: 'Salir',
  },
  fr: {
    unconfirmed:
      'Impossible de confirmer l’enregistrement de la correction. Vos modifications sont toujours là.',
    check: 'Vérifier les heures enregistrées',
    checking: 'Vérification de l’enregistrement de la correction…',
    unavailable: 'Impossible de vérifier la correction. Vous pouvez réessayer.',
    saved: 'La correction a été enregistrée.',
    refused: 'La correction n’a pas été enregistrée.',
    changed:
      'Le service a changé. Vérifiez les heures mises à jour avant de faire une autre correction.',
    submitted: 'Heures envoyées',
    latest: 'Heures mises à jour',
    loadFailed: 'Impossible de charger la dernière version.',
    leaveTitle: 'Quitter cette correction\u00a0?',
    leaveLine:
      'Votre correction est peut-être déjà enregistrée. Si vous quittez cet écran, le brouillon sera effacé.',
    stay: 'Rester',
    leave: 'Quitter',
  },
  pt: {
    unconfirmed:
      'Não foi possível confirmar se a correção foi guardada. As suas alterações continuam aqui.',
    check: 'Verificar horas guardadas',
    checking: 'A verificar se a correção foi guardada…',
    unavailable: 'Não foi possível verificar a correção. Pode voltar a verificar.',
    saved: 'A correção foi guardada.',
    refused: 'A correção não foi guardada.',
    changed: 'O turno mudou. Reveja as horas atualizadas antes de fazer outra correção.',
    submitted: 'Horas enviadas',
    latest: 'Horas atualizadas',
    loadFailed: 'Não foi possível carregar a versão mais recente.',
    leaveTitle: 'Sair da correção?',
    leaveLine: 'A correção pode já ter sido guardada. Se sair deste ecrã, o rascunho será apagado.',
    stay: 'Ficar',
    leave: 'Sair',
  },
} as const satisfies Record<Language, Record<string, string>>;

export type RecoveryWords = (typeof RECOVERY_WORDS)[Language];
