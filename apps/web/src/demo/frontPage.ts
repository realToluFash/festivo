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
  founding: (date: string) => string;
  secondHeading: string;
  secondOrder: readonly [string, string, string];
  signIn: string;
  status: string;
  language: string;
}

/** English: sc-166422’s Words section. es, fr and pt: the demo’s own until l10n’s translation ticket. */
export const FRONT_WORDS: Readonly<Record<FrontLang, FrontWords>> = {
  en: {
    headline: 'The guest list that keeps up',
    line: 'Until the day, a change shows on your guest list, your seating plan, your kitchen sheet and your door check-in. Guests answer on their own page, so you don’t retype their replies.',
    supports: [
      {
        heading: 'The answers come to you',
        proof:
          'Bring in the spreadsheet you already have, and fix problem rows before anything is created. One press opens your own WhatsApp on the guest’s chat, with the invitation already written. Guests answer on their own page, with no account, and can change their mind. You save places, and the guest names who fills them.',
      },
      {
        heading: 'The seating plan and the kitchen sheet keep up',
        proof:
          'Auto-seat by group and accept it table by table, checked against two of the access needs guests give: a seat near an exit, and space for a wheelchair. Allergies that guests or you enter go to the top of the kitchen sheet, and the sheet holds what was entered. Soirely reminds you when final numbers are due, keeps the copy you gave the kitchen, and lists every change since.',
      },
      {
        heading: 'The night runs from the same list',
        proof:
          'Scan a guest’s code at the door. Print door lists and table cards. The person on the microphone sees only their own cues, and a waiter knows what to do next.',
      },
    ],
    getStarted: 'Get started',
    pricing: 'Pricing',
    founding: (date) => `Founding offer for planners whose contract starts on or before ${date}.`,
    secondHeading: 'Around the guest list',
    secondOrder: [
      'The budget shows the margin left after what the vendors actually cost.',
      'A returning client’s enquiry opens with what they said last time.',
      'Soirely is in English, Spanish, French and Portuguese, for you and for each guest.',
    ],
    signIn: 'Sign in',
    status: 'Service status',
    language: 'Language',
  },
  es: {
    headline: 'La lista de invitados que se mantiene al día',
    line: 'Hasta el gran día, cada cambio aparece en su lista de invitados, su distribución de mesas, su hoja de cocina y su control de entrada. Los invitados responden en su propia página, así que usted no vuelve a escribir sus respuestas.',
    supports: [
      {
        heading: 'Las respuestas llegan a usted',
        proof:
          'Importe la hoja de cálculo que ya tiene y corrija las filas con problemas antes de crear nada. Una pulsación abre su propio WhatsApp en el chat del invitado, con la invitación ya redactada. Los invitados responden en su propia página, sin cuenta, y pueden cambiar de opinión. Usted reserva lugares y el invitado indica quién los ocupa.',
      },
      {
        heading: 'La distribución de mesas y la hoja de cocina se mantienen al día',
        proof:
          'Asigne asientos automáticamente por grupo y acéptelos mesa por mesa, comprobados según dos de las necesidades de accesibilidad que indican los invitados: un asiento cerca de una salida y espacio para una silla de ruedas. Las alergias que introducen los invitados o usted encabezan la hoja de cocina, y la hoja recoge lo que se introdujo. Soirely le recuerda cuándo vencen las cifras finales, guarda la copia que entregó a la cocina y enumera cada cambio desde entonces.',
      },
      {
        heading: 'La noche funciona con la misma lista',
        proof:
          'Escanee el código de un invitado en la puerta. Imprima las listas de entrada y las tarjetas de mesa. Quien está al micrófono solo ve sus propias señales, y un camarero sabe qué hacer a continuación.',
      },
    ],
    getStarted: 'Comenzar',
    pricing: 'Precios',
    founding: (date) =>
      `Oferta fundacional para organizadores cuyo contrato empiece el ${date} o antes.`,
    secondHeading: 'En torno a la lista de invitados',
    secondOrder: [
      'El presupuesto muestra el margen que queda tras lo que cuestan de verdad los proveedores.',
      'La consulta de un cliente que vuelve se abre con lo que dijo la última vez.',
      'Soirely está en inglés, español, francés y portugués, para usted y para cada invitado.',
    ],
    signIn: 'Iniciar sesión',
    status: 'Estado del servicio',
    language: 'Idioma',
  },
  fr: {
    headline: 'La liste d’invités qui suit le mouvement',
    line: 'Jusqu’au jour J, chaque changement apparaît sur votre liste d’invités, votre plan de table, votre fiche cuisine et votre contrôle des entrées. Les invités répondent sur leur propre page, vous n’avez donc pas à ressaisir leurs réponses.',
    supports: [
      {
        heading: 'Les réponses viennent à vous',
        proof:
          'Importez le tableur que vous avez déjà, et corrigez les lignes à problème avant que quoi que ce soit ne soit créé. Une pression ouvre votre propre WhatsApp sur la conversation de l’invité, avec l’invitation déjà rédigée. Les invités répondent sur leur propre page, sans compte, et peuvent changer d’avis. Vous réservez des places, et l’invité indique qui les occupe.',
      },
      {
        heading: 'Le plan de table et la fiche cuisine suivent',
        proof:
          'Placez les invités automatiquement par groupe et validez table par table, en tenant compte de deux des besoins d’accessibilité que les invités indiquent : une place près d’une sortie et un espace pour fauteuil roulant. Les allergies saisies par les invités ou par vous figurent en tête de la fiche cuisine, et la fiche reprend ce qui a été saisi. Soirely vous rappelle quand les chiffres définitifs sont attendus, conserve la copie remise à la cuisine et liste chaque changement depuis.',
      },
      {
        heading: 'La soirée se déroule à partir de la même liste',
        proof:
          'Scannez le code d’un invité à l’entrée. Imprimez les listes d’entrée et les cartons de table. La personne au micro ne voit que ses propres repères, et un serveur sait quoi faire ensuite.',
      },
    ],
    getStarted: 'Commencer',
    pricing: 'Tarifs',
    founding: (date) =>
      `Offre fondateurs pour les organisateurs dont le contrat commence au plus tard le ${date}.`,
    secondHeading: 'Autour de la liste d’invités',
    secondOrder: [
      'Le budget montre la marge qui reste après ce que coûtent réellement les prestataires.',
      'La demande d’un client qui revient s’ouvre sur ce qu’il vous avait dit la dernière fois.',
      'Soirely est en anglais, espagnol, français et portugais, pour vous et pour chaque invité.',
    ],
    signIn: 'Se connecter',
    status: 'État du service',
    language: 'Langue',
  },
  pt: {
    headline: 'A lista de convidados que acompanha tudo',
    line: 'Até ao grande dia, cada alteração aparece na sua lista de convidados, na disposição das mesas, na ficha da cozinha e no controlo de entradas. Os convidados respondem na sua própria página, por isso não volta a escrever as respostas deles.',
    supports: [
      {
        heading: 'As respostas vêm até si',
        proof:
          'Importe a folha de cálculo que já tem e corrija as linhas com problemas antes de criar o que quer que seja. Um toque abre o seu próprio WhatsApp na conversa do convidado, com o convite já escrito. Os convidados respondem na sua própria página, sem conta, e podem mudar de ideias. Reserva lugares, e o convidado indica quem os ocupa.',
      },
      {
        heading: 'A disposição das mesas e a ficha da cozinha acompanham',
        proof:
          'Distribua os lugares automaticamente por grupo e aceite mesa a mesa, verificando duas das necessidades de acessibilidade que os convidados indicam: um lugar perto de uma saída e espaço para uma cadeira de rodas. As alergias introduzidas pelos convidados ou por si ficam no topo da ficha da cozinha, e a ficha mostra o que foi introduzido. A Soirely lembra-o quando os números finais são devidos, guarda a cópia que entregou à cozinha e lista cada alteração desde então.',
      },
      {
        heading: 'A noite corre a partir da mesma lista',
        proof:
          'Leia o código de um convidado à entrada. Imprima as listas de entrada e os cartões de mesa. Quem está ao microfone vê apenas as suas próprias deixas, e um empregado de mesa sabe o que fazer a seguir.',
      },
    ],
    getStarted: 'Começar',
    pricing: 'Preços',
    founding: (date) =>
      `Oferta de fundador para organizadores cujo contrato comece até ${date}, inclusive.`,
    secondHeading: 'À volta da lista de convidados',
    secondOrder: [
      'O orçamento mostra a margem que resta depois do que os fornecedores custam de facto.',
      'O pedido de um cliente que regressa abre com o que disse da última vez.',
      'A Soirely está em inglês, espanhol, francês e português, para si e para cada convidado.',
    ],
    signIn: 'Iniciar sessão',
    status: 'Estado do serviço',
    language: 'Idioma',
  },
};

const DATE_LOCALES: Readonly<Record<FrontLang, string>> = {
  en: 'en-GB',
  es: 'es',
  fr: 'fr',
  pt: 'pt',
};

/** The last day a founding contract may start, as Pricing's offer terms write it: 31 March 2027 in English. */
export function foundingDate(lang: FrontLang): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[lang], { dateStyle: 'long', timeZone: 'UTC' }).format(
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
    name: 'English: at 1280 × 800 the supports sit above the ask; at 390 and 320 the ask sits under the line',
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
    key: 'no-room',
    name: 'Where the supports do not fit above the ask, at any width (the AC’s rule): the ask under the line, the supports after it. The demo does this by itself in any window too short for them',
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
