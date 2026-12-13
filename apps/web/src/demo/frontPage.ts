import { FOUNDING_LINE_ENDS } from './rules.ts';
import type { DemoLink } from './settings.ts';

export type FrontLang = 'en' | 'es' | 'fr' | 'pt';

export const FRONT_LANGS: readonly { code: FrontLang; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'pt', name: 'Português' },
];

export interface FrontSupport {
  heading: string;
  proof: string;
}

export interface FrontWords {
  headline: string;
  line: string;
  supports: readonly [FrontSupport, FrontSupport, FrontSupport];
  getStarted: string;
  pricing: string;
  founding: (until: string) => string;
  secondOrder: readonly [string, string, string];
  signIn: string;
  status: string;
  language: string;
}

/** Working copy, not the Words section: replaced word for word once sc-166422 has one. */
export const FRONT_WORDS: Readonly<Record<FrontLang, FrontWords>> = {
  en: {
    headline: 'Your guest list keeps up until the day.',
    line: 'Answers, plus-ones and allergies change until the very last week. Guests give theirs on their own page, and the list, the seating plan and the kitchen sheet change with them, without being retyped.',
    supports: [
      {
        heading: 'The answers come to you',
        proof:
          'Bring in the spreadsheet you already have and fix its problem rows before anything is created, then open each invitation in your own WhatsApp, already written. Guests answer on their own page with no account, can change their mind, and name who fills the places you saved for them.',
      },
      {
        heading: 'The room and the kitchen keep up',
        proof:
          'Auto-seat by group, accept it table by table, and see it checked for guests who need a seat near an exit or space for a wheelchair. The allergies guests give you sit at the top of the kitchen sheet, and Soirely reminds you when final numbers are due and lists every change since.',
      },
      {
        heading: 'The night runs from the same list',
        proof:
          'Scan each guest’s code at the door, and print door lists and table cards. Whoever is on the microphone sees only their own cues, and each waiter knows what to do next.',
      },
    ],
    getStarted: 'Get started',
    pricing: 'Pricing',
    founding: (until) => `A founding offer for the first planners, until ${until}.`,
    secondOrder: [
      'The budget shows the margin left after what the vendors actually cost.',
      'A returning client’s enquiry opens with what they told you last time.',
      'Soirely is in English, Spanish, French and Portuguese, for you and for each guest.',
    ],
    signIn: 'Sign in',
    status: 'Service status',
    language: 'Language',
  },
  es: {
    headline: 'Su lista de invitados se mantiene al día, hasta el gran día.',
    line: 'Las respuestas, los acompañantes y las alergias cambian hasta la última semana. Cada invitado responde en su propia página, y la lista, la distribución de mesas y la hoja de cocina cambian con él, sin volver a escribir nada.',
    supports: [
      {
        heading: 'Las respuestas llegan a usted',
        proof:
          'Importe la hoja de cálculo que ya tiene y corrija las filas con problemas antes de crear nada; después abra cada invitación, ya redactada, en su propio WhatsApp. Los invitados responden en su propia página, sin cuenta, pueden cambiar de opinión e indican quién ocupa los lugares que les reservó.',
      },
      {
        heading: 'La sala y la cocina se mantienen al día',
        proof:
          'Asigne asientos automáticamente por grupo, acéptelos mesa por mesa y compruebe el plano para quien necesita un asiento cerca de una salida o espacio para una silla de ruedas. Las alergias que le indican los invitados encabezan la hoja de cocina, y Soirely le recuerda cuándo vencen las cifras finales y enumera cada cambio desde entonces.',
      },
      {
        heading: 'La noche funciona con la misma lista',
        proof:
          'Escanee el código de cada invitado en la puerta e imprima las listas de entrada y las tarjetas de mesa. Quien está al micrófono solo ve sus propias señales, y cada camarero sabe qué hacer a continuación.',
      },
    ],
    getStarted: 'Comenzar',
    pricing: 'Precios',
    founding: (until) =>
      `Una oferta fundacional para los primeros organizadores, hasta el ${until}.`,
    secondOrder: [
      'El presupuesto muestra el margen que queda tras lo que cuestan de verdad los proveedores.',
      'La consulta de un cliente que vuelve se abre con lo que le dijo la última vez.',
      'Soirely está en inglés, español, francés y portugués, para usted y para cada invitado.',
    ],
    signIn: 'Iniciar sesión',
    status: 'Estado del servicio',
    language: 'Idioma',
  },
  fr: {
    headline: 'Votre liste d’invités suit le mouvement, jusqu’au jour J.',
    line: 'Les réponses, les accompagnants et les allergies changent jusqu’à la toute dernière semaine. Chaque invité répond sur sa propre page, et la liste, le plan de table et la fiche cuisine changent avec lui, sans que vous ayez à ressaisir quoi que ce soit.',
    supports: [
      {
        heading: 'Les réponses viennent à vous',
        proof:
          'Importez le tableur que vous avez déjà et corrigez les lignes à problème avant que quoi que ce soit ne soit créé, puis ouvrez chaque invitation, déjà rédigée, dans votre propre WhatsApp. Les invités répondent sur leur propre page, sans compte, peuvent changer d’avis et indiquent qui occupe les places que vous leur avez réservées.',
      },
      {
        heading: 'La salle et la cuisine suivent',
        proof:
          'Placez les invités automatiquement par groupe, validez table par table et vérifiez le plan pour ceux qui ont besoin d’une place près d’une sortie ou d’un espace pour un fauteuil roulant. Les allergies que les invités vous indiquent figurent en tête de la fiche cuisine, et Soirely vous rappelle quand les chiffres définitifs sont attendus et liste chaque changement depuis.',
      },
      {
        heading: 'La soirée se déroule à partir de la même liste',
        proof:
          'Scannez le code de chaque invité à l’entrée, et imprimez les listes d’entrée et les cartons de table. La personne au micro ne voit que ses propres repères, et chaque serveur sait quoi faire ensuite.',
      },
    ],
    getStarted: 'Commencer',
    pricing: 'Tarifs',
    founding: (until) => `Une offre fondateurs pour les premiers organisateurs, jusqu’au ${until}.`,
    secondOrder: [
      'Le budget montre la marge qui reste après ce que coûtent réellement les prestataires.',
      'La demande d’un client qui revient s’ouvre sur ce qu’il vous avait dit la dernière fois.',
      'Soirely parle anglais, espagnol, français et portugais, pour vous et pour chaque invité.',
    ],
    signIn: 'Se connecter',
    status: 'État du service',
    language: 'Langue',
  },
  pt: {
    headline: 'A sua lista de convidados acompanha tudo, até ao grande dia.',
    line: 'As respostas, os acompanhantes e as alergias mudam até à última semana. Cada convidado responde na sua própria página, e a lista, a disposição das mesas e a ficha da cozinha mudam com ele, sem voltar a escrever nada.',
    supports: [
      {
        heading: 'As respostas vêm até si',
        proof:
          'Importe a folha de cálculo que já tem e corrija as linhas com problemas antes de criar o que quer que seja; depois abra cada convite, já escrito, no seu próprio WhatsApp. Os convidados respondem na sua própria página, sem conta, podem mudar de ideias e indicam quem ocupa os lugares que lhes reservou.',
      },
      {
        heading: 'A sala e a cozinha acompanham',
        proof:
          'Distribua os lugares automaticamente por grupo, aceite mesa a mesa e verifique a planta para quem precisa de um lugar perto de uma saída ou de espaço para uma cadeira de rodas. As alergias que os convidados lhe indicam ficam no topo da ficha da cozinha, e a Soirely lembra-o quando os números finais são devidos e lista cada alteração desde então.',
      },
      {
        heading: 'A noite corre a partir da mesma lista',
        proof:
          'Leia o código de cada convidado à entrada e imprima as listas de entrada e os cartões de mesa. Quem está ao microfone vê apenas as suas próprias deixas, e cada empregado de mesa sabe o que fazer a seguir.',
      },
    ],
    getStarted: 'Começar',
    pricing: 'Preços',
    founding: (until) => `Uma oferta de fundador para os primeiros organizadores, até ${until}.`,
    secondOrder: [
      'O orçamento mostra a margem que resta depois do que os fornecedores custam de facto.',
      'O pedido de um cliente que regressa abre com o que lhe disse da última vez.',
      'A Soirely está em inglês, espanhol, francês e português, para si e para cada convidado.',
    ],
    signIn: 'Iniciar sessão',
    status: 'Estado do serviço',
    language: 'Idioma',
  },
};

/** The founding offer's last day, in the page's language and in UTC: the offer itself ends as Pricing's does. */
export function foundingUntil(lang: FrontLang): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(
    FOUNDING_LINE_ENDS - 1,
  );
}

/** 13 Dec 2026 at noon UTC, the day the story was drawn. */
export const FRONT_TODAY = Date.UTC(2026, 11, 13, 12);

export interface FrontState {
  key: string;
  name: string;
  lang: FrontLang;
  today: number;
  askUp?: boolean;
}

export const FRONT_STATES: readonly FrontState[] = [
  {
    key: 'en',
    name: 'English: at 1280 × 800 the supports sit above the ask; narrow the window to 390 or 320 and the ask moves under the line',
    lang: 'en',
    today: FRONT_TODAY,
  },
  {
    key: 'fr',
    name: 'French, about 30% longer: the fold at 1280 × 800, 390 and 320',
    lang: 'fr',
    today: FRONT_TODAY,
  },
  { key: 'es', name: 'Spanish, as the language pill gives it', lang: 'es', today: FRONT_TODAY },
  { key: 'pt', name: 'Portuguese, as the language pill gives it', lang: 'pt', today: FRONT_TODAY },
  {
    key: 'after-offer',
    name: 'From 1 Apr 2027 (UTC): the founding line gone, nothing in its place, the ask unchanged',
    lang: 'en',
    today: FOUNDING_LINE_ENDS,
  },
  {
    key: 'ask-up',
    name: 'ux’s proposal in #166432, not yet answered by pm: where the supports do not fit, the ask sits under the line at any width',
    lang: 'fr',
    today: FRONT_TODAY,
    askUp: true,
  },
  {
    key: 'signed-in',
    name: 'Signed in: the same page, as / does not read the session',
    lang: 'en',
    today: FRONT_TODAY,
  },
];

export function frontStateOf(key: string | null): FrontState {
  return FRONT_STATES.find((one) => one.key === key) ?? FRONT_STATES[0]!;
}

export const FRONT_PAGE_PATH = '/demo/front-page';

export const FRONT_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The front page: what Soirely does for a planner’s guest list, with the price a click away (sc-166422). Get started, then Back, plays sc-23146’s arrival',
    states: FRONT_STATES.map(({ key, name }) => ({
      to: `${FRONT_PAGE_PATH}?state=${key}`,
      name,
    })),
  },
];
