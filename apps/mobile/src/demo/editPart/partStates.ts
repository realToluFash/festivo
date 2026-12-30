import { SIX_HOSTS } from '../events/EventsSample.ts';
import type { Wall } from '../events/startOffsets.ts';
import type { StageState } from '../overviewStages/overviewStagesRules.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';
import {
  type Host,
  type ListDraft,
  draftOf as listOf,
  removedAt,
} from '../repeatingList/repeatingListRules.ts';
import type { Opens as ReplyByOpens } from '../replyBy/ReplyBySheet.tsx';
import type { Answer, Flow, Latest, Refusal } from './partFlow.ts';
import { latestOf, refusedNow } from './partLatest.ts';
import type { Draft, Part } from './partRules.ts';

/** A form part-way through already, for a state that opens there. */
export interface Opens {
  draft?: Partial<Draft>;
  /** A start as if it was picked just now: the end and Reply by have moved with it. */
  starts?: Wall;
  flow?: Partial<Flow>;
  shows?: 'discard' | 'latest' | 'sooner' | 'zone' | 'refused';
  search?: string;
  offers?: string;
  down?: boolean;
  replyBy?: ReplyByOpens;
}

export interface Start {
  page: 'about' | 'people';
  stage: StageState;
  part: Part | 'replyBy' | null;
  opens?: Opens;
  told?: (last: Told) => Told;
  saves?: readonly Answer[];
  reads?: readonly Latest[];
  /** Reply by was saved just now, and the page says so. */
  dated?: boolean;
}

const about = (part: Start['part'], more: Partial<Start> = {}): Start => ({
  page: 'about',
  stage: 'planning',
  part,
  ...more,
});
const people = (more: Partial<Start> = {}): Start => ({
  page: 'people',
  stage: 'planning',
  part: 'hosts',
  ...more,
});

const hosted =
  (names: readonly string[]) =>
  (last: Told): Told => ({ ...last, event: { ...last.event, hosts: names } });
const listed = (names: readonly string[]): ListDraft<Host> =>
  listOf(names.map((name, at) => ({ key: at + 1, name })));
const refused = (refusal: Refusal, notRead = false) => ({
  flow: { refusal, notRead },
});

const RENAMED = { name: 'Adaeze & Tunde get married' };
const FRIDAY = { date: '2026-11-06', time: '18:00' };
const TUESDAY = { date: '2026-11-03', time: '18:00' };
const LATER_END = { endTime: '17:00' };
const THREE = SIX_HOSTS.slice(0, 3);
const ASHCOMBE = {
  venue: 'Ashcombe House',
  address: '9 Rue des Tanneurs, 75003 Paris',
};

/** What each link opens on. Everything after it is reached by pressing. */
const STARTS = {
  page: about(null),
  name: about('name', { opens: { draft: RENAMED } }),
  type: about('type'),
  dates: about('dates'),
  zone: about('dates', { opens: { shows: 'zone', search: 'london' } }),
  'dates-moved': about('dates', { opens: { starts: FRIDAY } }),
  'dates-end-wrong': about('dates', { opens: { draft: { endDate: '2026-11-04' } } }),
  'dates-clocks-forward': about('dates', {
    opens: { starts: { date: '2027-03-28', time: '01:30' } },
  }),
  'dates-clocks-back': about('dates', {
    opens: { starts: { date: '2027-10-31', time: '01:30' } },
  }),
  'replies-sooner': about('dates', { opens: { starts: TUESDAY, shows: 'sooner' } }),
  'reply-by': about('replyBy'),
  'reply-by-sooner': about('replyBy', {
    opens: { replyBy: { day: '2026-11-01', shows: 'close' } },
  }),
  'reply-by-now': about('replyBy', { opens: { replyBy: { day: '2026-10-23', shows: 'close' } } }),
  'reply-by-saved': about(null, { dated: true }),
  venue: about('venue'),
  'venue-suggestions': about('venue', { opens: { draft: { address: 'ash' } } }),
  'venue-zone': about('venue', { opens: { draft: ASHCOMBE, offers: 'Europe/Paris' } }),
  'venue-down': about('venue', { opens: { draft: { address: 'Priory' }, down: true } }),
  hosts: people(),
  'hosts-removed': people({
    told: hosted(THREE),
    opens: { draft: { hosts: removedAt(listed(THREE), 2, THREE[2] ?? '') } },
  }),
  'hosts-refused': people({
    opens: { draft: { hosts: listed(['Adaeze Obi', '']) }, shows: 'refused' },
  }),
  'hosts-six': people({ told: hosted(SIX_HOSTS) }),
  'hosts-last': people({ told: hosted(['Adaeze Obi']) }),
  'hosts-none': people({ stage: 'setup', told: hosted([]) }),
  currency: about('currency'),
  'currency-none': about('currency', { opens: { search: 'zloti' } }),
  'currency-refused': about('currency', { opens: refused('inUse') }),
  'not-saved': about('name', { opens: { draft: RENAMED, ...refused('notSaved') } }),
  changed: about('dates', { opens: { starts: FRIDAY, ...refused('changed') } }),
  'changed-question': about('dates', {
    opens: { starts: FRIDAY, ...refused('changed'), shows: 'latest' },
  }),
  'latest-not-loaded': about('dates', { opens: { starts: FRIDAY, ...refused('changed', true) } }),
  'latest-loaded': about('dates', { told: latestOf('moved') }),
  forbidden: about('name', { opens: { draft: RENAMED, ...refused('forbidden') } }),
  gone: about('name', { opens: { draft: RENAMED, ...refused('gone') } }),
  ended: about('dates', {
    told: refusedNow('ended'),
    opens: { draft: LATER_END, ...refused('ended') },
  }),
  over: about(null, { told: refusedNow('ended') }),
  'called-off': about(null, { told: latestOf('calledOff') }),
  leaving: about('name', { opens: { draft: RENAMED, shows: 'discard' } }),
  'next-not-saved': about(null, { saves: ['notSaved'] }),
  'next-changed': about(null, { saves: ['changed'], reads: ['notRead', 'moved'] }),
  'next-changed-over': about(null, { saves: ['changed'], reads: ['over'] }),
  'next-changed-called-off': about(null, { saves: ['changed'], reads: ['calledOff'] }),
  'next-forbidden': about(null, { saves: ['forbidden'] }),
  'next-gone': about(null, { saves: ['gone'] }),
  'next-ended': about(null, { saves: ['ended'] }),
  'next-currency': about(null, { saves: ['inUse'] }),
} as const satisfies Record<string, Start>;

export type StateKey = keyof typeof STARTS;
export const STATE_KEYS = Object.keys(STARTS) as readonly StateKey[];

export const stateKeyOf = (raw: string | undefined): StateKey =>
  STATE_KEYS.find((key) => key === raw) ?? 'page';

export const startOf = (key: StateKey): Start => STARTS[key];
