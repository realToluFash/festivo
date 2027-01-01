import type { Language } from '../writeToGuests/writeWords.ts';

/** The API's own words to a guest, which the app's catalogue does not hold. A text stops where the words that introduce its link begin. */
const SENDS = {
  en: {
    dear: 'Dear {{greeting}},',
    footer: 'To answer {{hosts}}, reply on your page. This email cannot take replies.',
    replySubject: '{{event}}: please reply by {{replyBy}}',
    replyBody:
      'There is still time to reply to your invitation to {{event}} on {{date}}. Replies close on {{replyBy}}.',
    notSureSubject: 'Still not sure about {{event}}?',
    notSureBody:
      'You said you were not sure yet whether you could come to {{event}} on {{date}}. If you know now, you can change your answer until {{replyBy}}.',
    notSureBodyNoDate:
      'You said you were not sure yet whether you could come to {{event}} on {{date}}. If you know now, you can change your answer.',
    namesSubject: '{{event}}: we still need your answer',
    namesBody:
      'Please tell your hosts the names of the people coming with you to {{event}} on {{date}}.',
    namesButton: 'Add their names',
    mealsSubject: '{{event}}: please choose your meals by {{picksClose}}',
    mealsBody: 'Please choose your meals for {{event}} on {{date}} by {{picksClose}}.',
    mealsButton: 'Choose your meals',
    manySubject: '{{event}}: we still need your answer',
    manyBody: '{{event}} is on {{date}}. Your hosts still need:',
    manyReply: 'Your reply, by {{replyBy}}',
    manyNotSure: 'Your answer, once you know',
    manyNames: 'The names of the people coming with you',
    manyMeals: 'Your meal choices, by {{picksClose}}',
    open: 'Open your invitation',
    yes: "Yes, I'll be there",
    no: "Sorry, I can't",
    maybe: "I'm not sure yet",
    textReply:
      '{{hosts}}: {{greeting}}, can you come to {{event}} on {{date}}? Please reply by {{replyBy}}.',
    textNotSure:
      '{{hosts}}: {{greeting}}, you were not sure yet about {{event}} on {{date}}. If you know now, please reply by {{replyBy}}.',
    textNotSureNoDate:
      '{{hosts}}: {{greeting}}, you were not sure yet about {{event}} on {{date}}. If you know now, please reply.',
    textMany: '{{hosts}}: {{greeting}}, {{event}} on {{date}}: we still need {{list}}.',
    itemReply: 'your reply',
    itemNames: 'the names of the people coming with you',
    itemMeals: 'your meal choices',
    textStop: 'Reply STOP to opt out.',
    chatPage:
      'A reminder from {{hosts}} about {{event}} on {{date}}. We still need {{list}}. Open your page to finish. Please do not forward this message.',
    chatNoReply:
      'A reminder from {{hosts}} about {{event}} on {{date}}. Please use the buttons below to tell us whether you can come. If you are coming, your own page opens so you can finish your answer. Please do not forward this message.',
    chatNotSure:
      'A reminder from {{hosts}} about {{event}} on {{date}}. You were not sure whether you could come. If you know now, please answer below. If you are coming, your own page opens so you can finish your answer. Please do not forward this message.',
    chatItemReply: 'your answer',
    chatItemNotSure: 'your answer if you know now',
    chatItemNames: 'the names of the people coming with you',
    chatItemMeals: 'your meal choices',
    chatYes: 'Yes, I’ll be there',
    chatNo: 'Sorry, I can’t',
    chatMaybe: 'I’m not sure yet',
    chatOpen: 'Open your page',
    beforeSubject: '{{event}} on {{date}}: before you come',
    beforeOpening: '{{event}} is on {{date}}. Here is everything you need on the day.',
    when: 'When',
    whenValue: '{{date}} at {{time}}',
    where: 'Where',
    table: 'Your table',
    showCode: 'Show my check-in code',
    beforeText: '{{hosts}}: {{event}} is on {{date}}, {{time}} at {{venue}}.',
    beforeChat:
      '{{hosts}}: {{event}} is on {{date}}, {{time}} at {{venue}}. Tap My page for your details and check-in code.',
    myPage: 'My page',
  },
  es: {
    dear: 'Hola, {{greeting}}:',
    footer: 'Para responder a {{hosts}}, hágalo desde su página. Este correo no admite respuestas.',
    replySubject: '{{event}}: puede responder hasta el {{replyBy}}',
    replyBody:
      'Aún está a tiempo de responder a su invitación al evento {{event}}, que se celebra el {{date}}. El plazo de respuesta termina el {{replyBy}}.',
    notSureSubject: '¿Ya sabe si podrá ir a {{event}}?',
    notSureBody:
      'Respondió «Por confirmar» a su invitación al evento {{event}}, que se celebra el {{date}}. Si ya lo sabe, puede cambiar su respuesta hasta el {{replyBy}}.',
    notSureBodyNoDate:
      'Respondió «Por confirmar» a su invitación al evento {{event}}, que se celebra el {{date}}. Si ya lo sabe, puede cambiar su respuesta.',
    namesSubject: '{{event}}: todavía falta su respuesta',
    namesBody:
      'Indique los nombres de las personas que le acompañarán al evento {{event}}, que se celebra el {{date}}.',
    namesButton: 'Añadir sus nombres',
    mealsSubject: '{{event}}: elija sus platos hasta el {{picksClose}}',
    mealsBody:
      'Tiene hasta el {{picksClose}} para elegir sus platos del evento {{event}}, que se celebra el {{date}}.',
    mealsButton: 'Elegir sus platos',
    manySubject: '{{event}}: todavía falta su respuesta',
    manyBody: 'El evento {{event}} se celebra el {{date}}. Aún tiene pendiente:',
    manyReply: 'Su respuesta, hasta el {{replyBy}}',
    manyNotSure: 'Su respuesta definitiva, cuando lo sepa',
    manyNames: 'Los nombres de las personas que le acompañarán',
    manyMeals: 'La elección de sus platos, hasta el {{picksClose}}',
    open: 'Ver su invitación',
    yes: 'Sí, allí estaré',
    no: 'Lo siento, no puedo',
    maybe: 'Aún no lo sé',
    textReply:
      '{{hosts}}: {{greeting}}, ¿puede asistir a {{event}} el {{date}}? Responda antes del {{replyBy}}.',
    textNotSure:
      '{{hosts}}: {{greeting}}, para {{event}}, el {{date}}, su respuesta sigue por confirmar. Si ya lo sabe, responda antes del {{replyBy}}.',
    textNotSureNoDate:
      '{{hosts}}: {{greeting}}, para {{event}}, el {{date}}, su respuesta sigue por confirmar. Si ya lo sabe, responda.',
    textMany: '{{hosts}}: {{greeting}}, {{event}}, el {{date}}. Pendiente de su parte: {{list}}.',
    itemReply: 'su respuesta',
    itemNames: 'los nombres de sus acompañantes',
    itemMeals: 'los platos que elija',
    textStop: 'Responda STOP para dejar de recibir SMS.',
    chatPage:
      'Recordatorio de parte de {{hosts}} sobre el evento {{event}}, que se celebra el {{date}}. Aún falta lo siguiente: {{list}}. Abra su página para completarlo. Por favor, no reenvíe este mensaje.',
    chatNoReply:
      'Recordatorio de parte de {{hosts}} sobre el evento {{event}}, que se celebra el {{date}}. Indique si podrá asistir con uno de los botones de abajo. Si va a asistir, se abrirá su página personal para que complete su respuesta. Por favor, no reenvíe este mensaje.',
    chatNotSure:
      'Recordatorio de parte de {{hosts}} sobre el evento {{event}}, que se celebra el {{date}}. Su respuesta quedó por confirmar. Si ya sabe si podrá asistir, puede responder con uno de los botones de abajo. Si va a asistir, se abrirá su página personal para que complete su respuesta. Por favor, no reenvíe este mensaje.',
    chatItemReply: 'su respuesta',
    chatItemNotSure: 'su respuesta si ya sabe si podrá asistir',
    chatItemNames: 'los nombres de las personas que le acompañarán',
    chatItemMeals: 'la elección de sus platos',
    chatYes: 'Sí, allí estaré',
    chatNo: 'Lo siento, no puedo',
    chatMaybe: 'Aún no lo sé',
    chatOpen: 'Abrir su página',
    beforeSubject: '{{event}}, el {{date}}: antes de ir',
    beforeOpening:
      'El evento {{event}} se celebra el {{date}}. Aquí tiene todo lo que necesita para ese día.',
    when: 'Cuándo',
    whenValue: '{{date}}, a las {{time}}',
    where: 'Dónde',
    table: 'Su mesa',
    showCode: 'Mostrar mi código de acceso',
    beforeText: '{{hosts}}: {{event}} es el {{date}}, a las {{time}}, en {{venue}}.',
    beforeChat:
      '{{hosts}}: {{event}} es el {{date}}, a las {{time}}, en {{venue}}. Pulse Mi página para ver sus datos y su código de acceso.',
    myPage: 'Mi página',
  },
  fr: {
    dear: 'Bonjour {{greeting}},',
    footer:
      'Pour répondre à {{hosts}}, passez par votre page. Cet e-mail ne peut pas recevoir de réponse.',
    replySubject: '{{event}}\u00a0: répondez d’ici le {{replyBy}}',
    replyBody:
      'Il est encore temps de répondre à votre invitation à l’événement {{event}}, le {{date}}. Vous avez jusqu’au {{replyBy}} pour répondre.',
    notSureSubject: '{{event}}\u00a0: savez-vous maintenant si vous venez\u00a0?',
    notSureBody:
      'Vous avez répondu «\u00a0À confirmer\u00a0» à votre invitation à l’événement {{event}}, le {{date}}. Si vous le savez maintenant, vous pouvez modifier votre réponse jusqu’au {{replyBy}}.',
    notSureBodyNoDate:
      'Vous avez répondu «\u00a0À confirmer\u00a0» à votre invitation à l’événement {{event}}, le {{date}}. Si vous le savez maintenant, vous pouvez modifier votre réponse.',
    namesSubject: '{{event}}\u00a0: votre réponse est attendue',
    namesBody:
      'Indiquez le nom des personnes qui vous accompagneront à l’événement {{event}}, le {{date}}.',
    namesButton: 'Ajouter leurs noms',
    mealsSubject: '{{event}}\u00a0: choisissez vos plats d’ici le {{picksClose}}',
    mealsBody:
      'Choisissez vos plats pour l’événement {{event}}, le {{date}}, d’ici le {{picksClose}}.',
    mealsButton: 'Choisir vos plats',
    manySubject: '{{event}}\u00a0: votre réponse est attendue',
    manyBody: 'L’événement {{event}} a lieu le {{date}}. Il manque encore\u00a0:',
    manyReply: 'Votre réponse, d’ici le {{replyBy}}',
    manyNotSure: 'Votre réponse définitive, dès que vous la connaissez',
    manyNames: 'Le nom des personnes qui vous accompagneront',
    manyMeals: 'Vos choix de plats, d’ici le {{picksClose}}',
    open: 'Ouvrir votre invitation',
    yes: 'Oui, je serai là',
    no: 'Hélas, je ne pourrai pas',
    maybe: 'Je ne sais pas encore',
    textReply:
      '{{hosts}} : {{greeting}}, pourrez-vous venir à {{event}} le {{date}} ? Merci de répondre avant le {{replyBy}}.',
    textNotSure:
      '{{hosts}} : {{greeting}}, votre réponse pour {{event}}, le {{date}}, reste à confirmer. Si vous le savez maintenant, merci de répondre avant le {{replyBy}}.',
    textNotSureNoDate:
      '{{hosts}} : {{greeting}}, votre réponse pour {{event}}, le {{date}}, reste à confirmer. Si vous le savez maintenant, merci de répondre.',
    textMany: '{{hosts}} : {{greeting}}, {{event}}, le {{date}}. Il nous manque : {{list}}.',
    itemReply: 'votre réponse',
    itemNames: 'le nom des personnes qui vous accompagnent',
    itemMeals: 'vos choix de plats',
    textStop: 'Répondez STOP pour ne plus recevoir de SMS.',
    chatPage:
      'Un rappel envoyé par {{hosts}} pour l’événement {{event}}, le {{date}}. Il manque encore {{list}}. Ouvrez votre page pour compléter ces informations. Merci de ne pas transférer ce message.',
    chatNoReply:
      'Un rappel envoyé par {{hosts}} pour l’événement {{event}}, le {{date}}. Merci d’indiquer si vous pourrez venir à l’aide des boutons ci-dessous. Si vous venez, votre page personnelle s’ouvrira pour que vous puissiez compléter votre réponse. Merci de ne pas transférer ce message.',
    chatNotSure:
      'Un rappel envoyé par {{hosts}} pour l’événement {{event}}, le {{date}}. Vous aviez répondu «\u00a0À confirmer\u00a0». Si vous savez maintenant si vous pourrez venir, vous pouvez répondre ci-dessous. Si vous venez, votre page personnelle s’ouvrira pour que vous puissiez compléter votre réponse. Merci de ne pas transférer ce message.',
    chatItemReply: 'votre réponse',
    chatItemNotSure: 'votre réponse si vous savez maintenant si vous venez',
    chatItemNames: 'le nom des personnes qui vous accompagneront',
    chatItemMeals: 'vos choix de plats',
    chatYes: 'Oui, je serai là',
    chatNo: 'Hélas, je ne pourrai pas',
    chatMaybe: 'Je ne sais pas encore',
    chatOpen: 'Ouvrir votre page',
    beforeSubject: '{{event}}, le {{date}}\u00a0: avant de venir',
    beforeOpening:
      'L’événement {{event}} a lieu le {{date}} et vous trouverez ici tout ce qu’il vous faut pour le jour J.',
    when: 'Quand',
    whenValue: '{{date}} à {{time}}',
    where: 'Où',
    table: 'Votre table',
    showCode: 'Afficher mon code d’accès',
    beforeText: '{{hosts}} : {{event}} a lieu le {{date}} à {{time}}, à {{venue}}.',
    beforeChat:
      '{{hosts}}\u00a0: {{event}} a lieu le {{date}} à {{time}}, à {{venue}}. Appuyez sur Ma page pour voir vos informations et votre code d’accès.',
    myPage: 'Ma page',
  },
  pt: {
    dear: 'Olá, {{greeting}},',
    footer: 'Para responder a {{hosts}}, faça-o na sua página. Este e-mail não aceita respostas.',
    replySubject: '{{event}}: responda até {{replyBy}}',
    replyBody:
      'Ainda vai a tempo de responder ao convite para o evento {{event}} ({{date}}). Pode responder até {{replyBy}}.',
    notSureSubject: '{{event}}: já sabe se vem?',
    notSureBody:
      'Respondeu «Por confirmar» ao convite para o evento {{event}} ({{date}}). Se já souber, pode alterar a resposta até {{replyBy}}.',
    notSureBodyNoDate:
      'Respondeu «Por confirmar» ao convite para o evento {{event}} ({{date}}). Se já souber, pode alterar a resposta.',
    namesSubject: '{{event}}: ainda falta a sua resposta',
    namesBody: 'Indique os nomes dos seus acompanhantes no evento {{event}} ({{date}}).',
    namesButton: 'Adicionar os nomes',
    mealsSubject: '{{event}}: escolha as refeições até {{picksClose}}',
    mealsBody: 'Escolha as suas refeições para o evento {{event}} ({{date}}) até {{picksClose}}.',
    mealsButton: 'Escolher as refeições',
    manySubject: '{{event}}: ainda falta a sua resposta',
    manyBody: 'Sobre o evento {{event}} ({{date}}), ainda tem pendente:',
    manyReply: 'A sua resposta, até {{replyBy}}',
    manyNotSure: 'A sua resposta final, quando souber',
    manyNames: 'Os nomes dos seus acompanhantes',
    manyMeals: 'As suas escolhas de refeição, até {{picksClose}}',
    open: 'Abrir o seu convite',
    yes: 'Sim, lá estarei',
    no: 'Lamento, não posso',
    maybe: 'Ainda não sei',
    textReply:
      '{{hosts}}: {{greeting}}, pode vir a {{event}} no dia {{date}}? Responda até {{replyBy}}.',
    textNotSure:
      '{{hosts}}: {{greeting}}, a sua resposta para {{event}}, no dia {{date}}, ficou por confirmar. Se agora souber, responda até {{replyBy}}.',
    textNotSureNoDate:
      '{{hosts}}: {{greeting}}, a sua resposta para {{event}}, no dia {{date}}, ficou por confirmar. Se agora souber, responda.',
    textMany: '{{hosts}}: {{greeting}}, {{event}}, no dia {{date}}. Falta-nos: {{list}}.',
    itemReply: 'a sua resposta',
    itemNames: 'os nomes dos seus acompanhantes',
    itemMeals: 'os pratos que escolher',
    textStop: 'Responda STOP para deixar de receber SMS.',
    chatPage:
      'Um lembrete de {{hosts}} sobre o evento {{event}}, no dia {{date}}. Ainda falta o seguinte: {{list}}. Abra a sua página para completar o que falta. Por favor, não reencaminhe esta mensagem.',
    chatNoReply:
      'Um lembrete de {{hosts}} sobre o evento {{event}}, no dia {{date}}. Indique se pode vir com um dos botões abaixo. Se vier, abre-se a sua página pessoal, onde pode completar a sua resposta. Por favor, não reencaminhe esta mensagem.',
    chatNotSure:
      'Um lembrete de {{hosts}} sobre o evento {{event}}, no dia {{date}}. A sua resposta ficou por confirmar. Se já souber se vem, pode responder com um dos botões abaixo. Se vier, abre-se a sua página pessoal, onde pode completar a sua resposta. Por favor, não reencaminhe esta mensagem.',
    chatItemReply: 'a sua resposta',
    chatItemNotSure: 'a sua resposta se já souber se vem',
    chatItemNames: 'os nomes dos seus acompanhantes',
    chatItemMeals: 'as suas escolhas de refeição',
    chatYes: 'Sim, lá estarei',
    chatNo: 'Lamento, não posso',
    chatMaybe: 'Ainda não sei',
    chatOpen: 'Abrir a sua página',
    beforeSubject: '{{event}} · {{date}} · Antes de ir',
    beforeOpening: 'Para o evento {{event}}, {{date}}, reunimos aqui tudo o que precisa.',
    when: 'Quando',
    whenValue: '{{date}}, às {{time}}',
    where: 'Onde',
    table: 'A sua mesa',
    showCode: 'Mostrar o meu código de acesso',
    beforeText: '{{hosts}}: {{event}} é em {{date}}, às {{time}}, em {{venue}}.',
    beforeChat:
      '{{hosts}}: {{event}} é em {{date}}, às {{time}}, em {{venue}}. Toque em A minha página para ver os seus dados e o código de acesso.',
    myPage: 'A minha página',
  },
} as const;

export type SendKey = keyof (typeof SENDS)['en'];

export const SEND_WORDS: Readonly<Record<Language, Readonly<Record<SendKey, string>>>> = SENDS;
