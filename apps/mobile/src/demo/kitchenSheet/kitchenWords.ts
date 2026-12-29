export type KitchenLang = 'en' | 'es' | 'fr' | 'pt';

const EN = {
  tryAgain: 'Try again',
  title: 'Kitchen sheet',
  download: 'Download PDF',
  downloading: 'Downloading',
  downloadingLine: 'The share sheet opens when the PDF is ready.',
  downloadFailed:
    'The kitchen sheet could not be downloaded. Nothing was shared. Check your connection and try again.',
  loading: 'Loading the kitchen sheet…',
  loadFailed: 'The kitchen sheet could not be loaded. Check your connection and try again.',
  finalNumbers: 'Final numbers',
  due: 'Final numbers due',
  give: 'Give final numbers…',
  giveTitle: 'Give the kitchen final numbers',
  giveBody:
    'Download the kitchen sheet as a PDF and pass it on to the kitchen yourself. Soirely keeps this copy as the numbers you gave, and sends it to nobody.',
  cancel: 'Cancel',
  close: 'Close',
  making: 'Making the PDF',
  failed: 'The PDF could not be made, so nothing has been recorded.',
  given: 'Given to the kitchen. A copy is kept on this page.',
  copyDownload: 'Download this copy',
  copyFailed: 'The copy could not be downloaded. Try again.',
  copy: (day: string, time: string, by: string) =>
    `Given to the kitchen on ${day} at ${time} by ${by}`,
  checking: 'Checking whether this copy was saved…',
  checkFailed:
    'We could not confirm whether this copy was saved. Check your connection, then select Check again.',
  checkAgain: 'Check again',
  nothing: 'This copy was not saved.',
  nothingOther: (day: string, time: string, by: string) =>
    `This copy was not saved. Another copy was given to the kitchen on ${day} at ${time} by ${by}.`,
  why: 'Check whether this copy was saved before giving final numbers again.',
};

export type KitchenWords = typeof EN;

/** The web's and Menu's own translations. The recovery lines and the failed load have none yet, so they stay English (sc-209123). */
const TRANSLATED: Record<Exclude<KitchenLang, 'en'>, Partial<KitchenWords>> = {
  fr: {
    tryAgain: 'Réessayer',
    title: 'Fiche cuisine',
    download: 'Télécharger le PDF',
    downloading: 'Téléchargement',
    downloadingLine: 'Vous pourrez la partager dès que le PDF sera prêt.',
    downloadFailed:
      'Impossible de télécharger la fiche cuisine. Rien n’a été partagé. Vérifiez votre connexion et réessayez.',
    loading: 'Chargement de la fiche cuisine…',
    finalNumbers: 'Chiffres définitifs',
    due: 'Date limite des chiffres définitifs',
    give: 'Donner les chiffres définitifs…',
    giveTitle: 'Donner les chiffres définitifs à la cuisine',
    giveBody:
      'Téléchargez la fiche cuisine en PDF et remettez-la vous-même à la cuisine. Soirely conserve cette copie comme trace des chiffres donnés et ne l’envoie à personne.',
    cancel: 'Annuler',
    close: 'Fermer',
    making: 'Création du PDF',
    failed: 'Le PDF n’a pas pu être créé, donc rien n’a été enregistré.',
    given: 'Chiffres donnés à la cuisine. Une copie est conservée sur cette page.',
    copyDownload: 'Télécharger cette copie',
    copyFailed: 'La copie n’a pas pu être téléchargée. Réessayez.',
    copy: (day, time, by) => `Donnés à la cuisine le ${day} à ${time} par ${by}`,
  },
  es: {
    tryAgain: 'Reintentar',
    title: 'Hoja de cocina',
    download: 'Descargar PDF',
    downloading: 'Descargando',
    downloadingLine: 'Cuando el PDF esté listo, podrá compartirlo.',
    downloadFailed:
      'No se ha podido descargar la hoja de cocina. No se ha compartido nada. Compruebe su conexión e inténtelo de nuevo.',
    loading: 'Cargando la hoja de cocina…',
    finalNumbers: 'Cifras definitivas',
    due: 'Plazo de las cifras definitivas',
    give: 'Entregar cifras definitivas…',
    giveTitle: 'Entregar las cifras definitivas a cocina',
    giveBody:
      'Descargue la hoja de cocina en PDF y hágasela llegar a cocina. Soirely guarda esta copia como constancia de las cifras entregadas y no se la envía a nadie.',
    cancel: 'Cancelar',
    close: 'Cerrar',
    making: 'Generando el PDF',
    failed: 'No se ha podido generar el PDF, así que no se ha registrado nada.',
    given: 'Cifras entregadas a cocina. Hay una copia guardada en esta página.',
    copyDownload: 'Descargar esta copia',
    copyFailed: 'No se ha podido descargar la copia. Vuelva a intentarlo.',
    copy: (day, time, by) => `Entregadas a cocina el ${day} a las ${time} por ${by}`,
  },
  pt: {
    tryAgain: 'Tentar novamente',
    title: 'Folha da cozinha',
    download: 'Transferir PDF',
    downloading: 'A transferir',
    downloadingLine: 'Quando o PDF estiver pronto, vai poder partilhá-lo.',
    downloadFailed:
      'Não foi possível transferir a folha da cozinha. Nada foi partilhado. Verifique a ligação e tente novamente.',
    loading: 'A carregar a folha da cozinha…',
    finalNumbers: 'Números finais',
    due: 'Prazo dos números finais',
    give: 'Entregar os números finais…',
    giveTitle: 'Entregar os números finais à cozinha',
    giveBody:
      'Transfira a folha da cozinha em PDF e entregue-a à cozinha. O Soirely guarda esta cópia como registo dos números entregues e não a envia a ninguém.',
    cancel: 'Cancelar',
    close: 'Fechar',
    making: 'A criar o PDF',
    failed: 'Não foi possível criar o PDF, por isso nada foi registado.',
    given: 'Números entregues à cozinha. Fica uma cópia guardada nesta página.',
    copyDownload: 'Transferir esta cópia',
    copyFailed: 'Não foi possível transferir a cópia. Tente novamente.',
    copy: (day, time, by) => `Entregues à cozinha: ${day}, ${time}, por ${by}`,
  },
};

export function kitchenWords(lang: KitchenLang): KitchenWords {
  return lang === 'en' ? EN : { ...EN, ...TRANSLATED[lang] };
}

export function kitchenLangOf(value: string | undefined): KitchenLang {
  return value === 'fr' || value === 'es' || value === 'pt' ? value : 'en';
}
