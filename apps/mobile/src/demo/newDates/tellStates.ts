import { linkedPath } from '../../linkedPath.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';

/** The notice of moved dates, asked before it is sent, over the Overview it was changed from (sc-219127). */
export const TELL_STATES = [
  'tellAsked',
  'tellAskedOneLonger',
  'tellAskedLonger',
  'tellAskedNoTexts',
  'tellAskedOther',
] as const;
export type TellState = (typeof TELL_STATES)[number];

export function tellStateOf(value: string | undefined): TellState | null {
  return TELL_STATES.find((state) => state === value) ?? null;
}

const TELL_PATH = '/demo/write-to-guests';
export const tellHref = (state: TellState) => `${TELL_PATH}?state=${state}`;

/** A link to a notice still among the pages open goes back to it, as it was left. */
export function opensTell(link: string, state: TellState): boolean {
  const [path, asked = ''] = linkedPath(link).split('?');

  return path === TELL_PATH && asked.split('&').includes(`state=${state}`);
}

export interface TellFigures {
  guests: number;
  email: number;
  sms: number;
  whatsApp: number;
  credits: number;
  balance: number;
  /** The texts the question makes longer, and what that adds to the credits: two counts, as a text may gain more than one part. */
  longer: { texts: number; credits: number } | null;
  unreached: readonly {
    name: string;
    why: readonly ('noEmail' | 'noPhone' | 'unsubscribed' | 'stoppedTexts')[];
  }[];
}

const BALANCE = 1500;
const ASKED: TellFigures = {
  guests: 130,
  email: 128,
  sms: 30,
  whatsApp: 4,
  credits: 43,
  balance: BALANCE,
  longer: null,
  unreached: [
    { name: 'Joaquín Ruiz', why: ['noEmail', 'noPhone'] },
    { name: 'Sophie Laurent', why: ['unsubscribed', 'stoppedTexts'] },
  ],
};

export const TELL_FIGURES: Record<TellState, TellFigures> = {
  tellAsked: ASKED,
  tellAskedOneLonger: { ...ASKED, credits: 44, longer: { texts: 1, credits: 1 } },
  tellAskedLonger: { ...ASKED, credits: 65, longer: { texts: 22, credits: 22 } },
  tellAskedNoTexts: { ...ASKED, sms: 0, credits: 13 },
  tellAskedOther: {
    guests: 84,
    email: 83,
    sms: 18,
    whatsApp: 2,
    credits: 37,
    balance: BALANCE,
    longer: { texts: 12, credits: 12 },
    unreached: [{ name: 'Tom Hughes', why: ['noEmail', 'noPhone'] }],
  },
};

const TO_SUNDAY = '2026-11-08T15:00:00Z';

/** The Overview behind: the wedding with its last day moved from Saturday to Sunday, or a second one on the same dates. */
export function movedIn(state: TellState, told: Told): Told {
  const other = state === 'tellAskedOther';

  return {
    ...told,
    event: {
      ...told.event,
      endsAt: TO_SUNDAY,
      ...(other && { name: 'Zainab & Kola’s wedding', hosts: ['Zainab Bello', 'Kola Ade'] }),
    },
  };
}

export const WAS_TO_SATURDAY = '2026-11-07T15:00:00Z';
