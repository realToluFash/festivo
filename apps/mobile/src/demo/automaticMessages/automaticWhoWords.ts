/** Who it reached's own copy, settled on sc-190521 and sc-202705. `whenItGoesAloud` has no translation yet, so it is the board's English in all four. */
export const WHO_WORDS = {
  en: {
    hadNeither_one: '{{count, number}} guest had no email address or phone number',
    hadNeither_other: '{{count, number}} guests had no email address or phone number',
    whenSent: 'When it was sent',
    whenItGoesAloud: 'When it goes, at the end of this page',
    backAloud: 'Back, {{destination}}',
    resendOptions: 'Review resend options',
    peopleChanged: 'The recipient list has changed. Nothing was sent. Review the list, then send.',
    costChanged: 'The cost has changed. Nothing was sent. Review the cost, then send.',
    bothChanged:
      'The recipient list and the cost have changed. Nothing was sent. Review both, then send.',
    goesTo: 'To {{recipients}}',
    newOne: '{{name}} (new)',
    noLonger: '{{name}} is no longer included.',
    usesWas: '{{uses}} (was {{previous, number}}).',
  },
  es: {
    hadNeither_one:
      '{{count, number}} invitado no tenía ni correo electrónico ni número de teléfono',
    hadNeither_many:
      '{{count, number}} de invitados no tenían ni correo electrónico ni número de teléfono',
    hadNeither_other:
      '{{count, number}} invitados no tenían ni correo electrónico ni número de teléfono',
    whenSent: 'En el momento del envío',
    whenItGoesAloud: 'When it goes, at the end of this page',
    backAloud: 'Volver, {{destination}}',
    resendOptions: 'Ver opciones de reenvío',
    peopleChanged:
      'La lista de destinatarios ha cambiado. No se ha enviado nada. Revise la lista antes de enviar.',
    costChanged: 'El coste ha cambiado. No se ha enviado nada. Revise el coste antes de enviar.',
    bothChanged:
      'La lista de destinatarios y el coste han cambiado. No se ha enviado nada. Revise ambos antes de enviar.',
    goesTo: 'Para {{recipients}}',
    newOne: '{{name}} (se añade)',
    noLonger: '{{name}} ya no está en la lista.',
    usesWas: '{{uses}} (antes {{previous, number}}).',
  },
  fr: {
    hadNeither_one: '{{count, number}} invité n’avait ni adresse e-mail ni numéro de téléphone',
    hadNeither_many:
      '{{count, number}} d’invités n’avaient ni adresse e-mail ni numéro de téléphone',
    hadNeither_other:
      '{{count, number}} invités n’avaient ni adresse e-mail ni numéro de téléphone',
    whenSent: 'Au moment de l’envoi',
    whenItGoesAloud: 'When it goes, at the end of this page',
    backAloud: 'Retour, {{destination}}',
    resendOptions: 'Voir les options de renvoi',
    peopleChanged:
      'La liste des destinataires a changé. Rien n’a été envoyé. Vérifiez la liste avant d’envoyer.',
    costChanged: 'Le coût a changé. Rien n’a été envoyé. Vérifiez le coût avant d’envoyer.',
    bothChanged:
      'La liste des destinataires et le coût ont changé. Rien n’a été envoyé. Vérifiez les deux avant d’envoyer.',
    goesTo: 'À {{recipients}}',
    newOne: '{{name}} (ajout)',
    noLonger: '{{name}} ne figure plus dans la liste.',
    usesWas: '{{uses}} (contre {{previous, number}} auparavant).',
  },
  pt: {
    hadNeither_one:
      '{{count, number}} convidado não tinha endereço de e-mail nem número de telefone',
    hadNeither_many:
      '{{count, number}} de convidados não tinham endereço de e-mail nem número de telefone',
    hadNeither_other:
      '{{count, number}} convidados não tinham endereço de e-mail nem número de telefone',
    whenSent: 'No momento do envio',
    whenItGoesAloud: 'When it goes, at the end of this page',
    backAloud: 'Voltar, {{destination}}',
    resendOptions: 'Ver opções de reenvio',
    peopleChanged:
      'A lista de destinatários mudou. Nada foi enviado. Reveja a lista antes de enviar.',
    costChanged: 'O custo mudou. Nada foi enviado. Reveja o custo antes de enviar.',
    bothChanged:
      'A lista de destinatários e o custo mudaram. Nada foi enviado. Reveja ambos antes de enviar.',
    goesTo: 'Para {{recipients}}',
    newOne: '{{name}} (entra agora)',
    noLonger: '{{name}} já não está na lista.',
    usesWas: '{{uses}} (antes {{previous, number}}).',
  },
} as const;
