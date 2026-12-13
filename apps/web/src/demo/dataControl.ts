import { countryChoices } from '@soirely/domain';

import { AS_ADMIN, instantWords, type ReaderZone, runAfter, zoneFor } from './dataSettings.ts';
import { type WriteSwitch, writePressed, writeSettled } from './guestsWrite.ts';
import { SAMPLE } from './rules.ts';
import { type DemoLink, VIEWERS, type Viewer } from './settings.ts';

export type DataControlPage =
  'hub' | 'emailDomains' | 'auditLog' | 'export' | 'deleteGuestData' | 'guestRequest';

const SUB_PATHS: Record<DataControlPage, string> = {
  hub: '',
  emailDomains: '/email-domains',
  auditLog: '/audit-log',
  export: '/export',
  deleteGuestData: '/delete-guest-data',
  guestRequest: '/guest-request',
};

export const DATA_CONTROL_ROOT = '/demo/settings/data-and-control';

export function dataControlPath(
  page: DataControlPage,
  viewer: Pick<Viewer, 'key'>,
  state?: string,
): string {
  const query = new URLSearchParams();
  if (viewer.key !== 'folake') query.set('as', viewer.key);
  if (state != null) query.set('state', state);
  const search = query.toString();

  return `${DATA_CONTROL_ROOT}${SUB_PATHS[page]}${search === '' ? '' : `?${search}`}`;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function plusDays(at: string, days: number): string {
  return new Date(new Date(at).getTime() + days * DAY_MS).toISOString();
}

/** The sample's one now, and every instant derived from it (enterprise-b-spec §2). */
export const CLOCK = {
  now: '2026-10-19T10:12:00+01:00',
  proved: '2026-10-06T11:02:00+01:00',
  added: '2026-10-16T16:45:00+01:00',
  onSwitched: '2026-09-19T11:05:00+01:00',
  failedAdded: '2026-10-05T09:30:00+01:00',
  missing: '2026-10-17T14:20:00+01:00',
  asked: '2026-10-19T09:30:00+01:00',
  ready: '2026-10-19T09:52:00+01:00',
  used: '2026-10-19T10:05:00+01:00',
  expired: '2026-10-20T11:00:00+01:00',
  notice: '2026-10-17T14:20:00+01:00',
} as const;

export const CHECK_DAYS = 7;
export const ONLY_DAYS = 14;
export const PUT_BACK_DAYS = 14;

export const RUN_AT = runAfter(CLOCK.notice);
export const LINK_UNTIL = plusDays(CLOCK.ready, 1);
export const NEXT_EXPORT = plusDays(CLOCK.asked, 1);
export const ORG = SAMPLE.organisation;
export const ASKER = VIEWERS.folake;

export { zoneFor };

export function when(at: string, locale: string, zone: ReaderZone): string {
  return instantWords(at, zone, locale);
}

export function dayOf(at: string, locale: string, zone: ReaderZone, year = false): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: zone ?? 'UTC',
  }).format(new Date(at));
}

export const SHARED_WORDS = {
  back: 'Data and control',
  contact: 'Contact Soirely about Enterprise',
  enterprise: 'Enterprise',
  failedLine: 'Check your connection and try again.',
  tryAgain: 'Try again',
  ready: 'Ready',
} as const;

export const HUB_WORDS = {
  title: 'Data and control',
  control: 'Control',
  data: 'Data',
  emailDomains: 'Email domains',
  auditLog: 'Audit log',
  export: 'Export all data',
  deleteGuestData: 'Delete guest data after an event',
  guestRequest: 'A guest’s request',
  loading: 'Loading Data and control…',
  failed: 'We could not load Data and control.',
  download: 'Download',
  seeRecord: 'See the record',
  prove: 'Prove a domain',
  checkRun: (count: number) => `Check the ${count} events`,
  downloaded: 'Downloaded',
} as const;

/** The Control group's Assistant row (sc-3991): on every plan, an owner's switch, saved at once. */
export const ASSISTANT_WORDS = {
  title: 'Assistant',
  line: 'Your team’s questions, and the parts of an event they’re looking at, go to an AI model. Guests’ names and contact details are never sent.',
  ownerOnly: 'Only an owner can change this.',
  on: 'On',
  off: 'Off',
  failedOn: 'Not saved, so the assistant is still on. Check your connection and try again.',
  failedOff: 'Not saved, so the assistant is still off. Check your connection and try again.',
} as const;

/** `free` is never on Enterprise before sc-150569; `fixed` the same organisation under its 365-day rule. */
export type HubPlan = 'enterprise' | 'free' | 'fixed' | 'left';
export type HubSetup = 'live' | 'quiet' | 'new';
export type Exported = 'ready' | 'used' | 'none';

export interface HubView {
  plan: HubPlan;
  setup: HubSetup;
  exported: Exported;
  runEvents: number;
}

export type HubStep = 'download' | 'seeRecord' | 'prove' | 'contact' | 'checkRun';

export interface HubCard {
  says: string;
  line: string;
  step: HubStep | null;
}

export const HUB_STATES = [
  'hub',
  'quiet',
  'new',
  'locked',
  'locked_ready',
  'fixed',
  'fixed_run',
  'downgraded',
  'run_empty',
  'loading',
  'failed',
  'assistant_on',
  'assistant_off',
  'assistant_admin_on',
  'assistant_admin_off',
  'assistant_free',
  'assistant_save_failed',
  'assistant_save_refused',
  'assistant_not_offered',
  'assistant_admin_not_offered',
  'assistant_not_offered_hk',
  'assistant_not_offered_es',
  'assistant_not_offered_fr',
  'assistant_not_offered_pt',
];

const ASSISTANT_OFF: ReadonlySet<string> = new Set(['assistant_off', 'assistant_admin_off']);
export const ASSISTANT_AS_ADMIN: readonly string[] = [
  'assistant_admin_on',
  'assistant_admin_off',
  'assistant_admin_not_offered',
];

export type NotOfferedLang = 'en' | 'es' | 'fr' | 'pt';

/** sc-159250's line, proposed for [en]; es, fr and pt are the demo's proposals for [l10n]. fr and pt name the country in brackets, as en or a preposition would have to agree with it. */
const NOT_OFFERED_LINES: Record<NotOfferedLang, (country: string) => string> = {
  en: (country) =>
    `The assistant isn’t offered to organisations in ${country}, because Anthropic, the AI provider it runs on, doesn’t serve it there.`,
  es: (country) =>
    `El asistente no se ofrece a organizaciones en ${country}, porque Anthropic, el proveedor de IA con el que funciona, no da servicio allí.`,
  fr: (country) =>
    `L’assistant n’est pas proposé aux organisations de ce pays (${country}), car Anthropic, le fournisseur d’IA sur lequel il repose, n’y est pas disponible.`,
  pt: (country) =>
    `O assistente não é oferecido a organizações deste país (${country}), porque a Anthropic, o fornecedor de IA em que funciona, não presta serviço lá.`,
};

export interface NotOffered {
  country: string;
  lang: NotOfferedLang;
}

/** The organisation's country is not on Anthropic's list (sc-159250): CN in the sample, HK in one state, the line in the reader's language in three. */
export function assistantNotOffered(state: string): NotOffered | null {
  const lang = (['es', 'fr', 'pt'] as const).find(
    (one) => state === `assistant_not_offered_${one}`,
  );
  const known =
    lang != null ||
    ['assistant_not_offered', 'assistant_admin_not_offered', 'assistant_not_offered_hk'].includes(
      state,
    );
  if (!known) return null;

  return { country: state === 'assistant_not_offered_hk' ? 'HK' : 'CN', lang: lang ?? 'en' };
}

/** The country named as Settings › General names it, in the reader's language (CLDR). */
export function notOfferedLine({ country, lang }: NotOffered): string {
  const name = countryChoices(lang).find((one) => one.code === country)?.name ?? country;

  return NOT_OFFERED_LINES[lang](name);
}

export const ASSISTANT_SAVE_MS = 600;

/** sc-3978's switch, with `canChange` for an owner: a failed save puts it back where it was (pm, #144350). */
export function assistantStart(state: string, owns: boolean): WriteSwitch {
  const on = !ASSISTANT_OFF.has(state);

  return {
    shown: on,
    saved: on,
    busy: false,
    failed: state === 'assistant_save_failed',
    canChange: owns,
  };
}

export type AssistantAnswer = 'saved' | 'failed' | 'refused';

/** In the sample, `assistant_save_failed` cannot reach the server and `assistant_save_refused` is answered 403 `owner_required`. */
export function assistantAnswer(state: string): AssistantAnswer {
  if (state === 'assistant_save_failed') return 'failed';
  if (state === 'assistant_save_refused') return 'refused';

  return 'saved';
}

/** Unlike sc-3978, the switch stays usable while it saves, and the last flip is the one saved. */
export function assistantPressed(now: WriteSwitch, next: boolean): WriteSwitch {
  return writePressed(now, next, { lock: false });
}

/** Refused, the switch goes back with no connection line and the row becomes an admin's. */
export function assistantSettled(now: WriteSwitch, answer: AssistantAnswer): WriteSwitch {
  if (answer === 'refused') return { ...writeSettled(now, false), failed: false, canChange: false };

  return writeSettled(now, answer === 'saved');
}

/** Names the outcome first, as a screen reader hears the line and not the switch going back. */
export function assistantFailedLine(saved: boolean): string {
  return saved ? ASSISTANT_WORDS.failedOn : ASSISTANT_WORDS.failedOff;
}

export interface AssistantRow {
  title: string;
  line: string;
  canChange: boolean;
  note: string | null;
}

/** No Enterprise tag on any plan (owner, 19 Oct); an admin reads it with no switch. */
export function assistantRow(canChange: boolean): AssistantRow {
  return {
    title: ASSISTANT_WORDS.title,
    line: ASSISTANT_WORDS.line,
    canChange,
    note: canChange ? null : ASSISTANT_WORDS.ownerOnly,
  };
}

export function hubStart(state: string): { load: 'loaded' | 'loading' | 'failed'; view: HubView } {
  const live: HubView = {
    plan: 'enterprise',
    setup: 'live',
    exported: 'ready',
    runEvents: RUN_COUNT,
  };

  switch (state) {
    case 'quiet':
      return { load: 'loaded', view: { ...live, setup: 'quiet', exported: 'none' } };
    case 'new':
      return { load: 'loaded', view: { ...live, setup: 'new', exported: 'none' } };
    case 'locked':
    case 'assistant_free':
      return { load: 'loaded', view: { ...live, plan: 'free', setup: 'new', exported: 'none' } };
    case 'locked_ready':
      return { load: 'loaded', view: { ...live, plan: 'free', setup: 'new', exported: 'ready' } };
    case 'fixed':
    case 'fixed_run':
      return {
        load: 'loaded',
        view: {
          plan: 'fixed',
          setup: 'new',
          exported: 'none',
          runEvents: state === 'fixed' ? 0 : RUN_COUNT,
        },
      };
    case 'downgraded':
      return { load: 'loaded', view: { ...live, plan: 'left', exported: 'none' } };
    case 'run_empty':
      return { load: 'loaded', view: { ...live, runEvents: 0 } };
    case 'loading':
    case 'failed':
      return { load: state, view: live };
    default:
      return { load: 'loaded', view: live };
  }
}

export const RUN_COUNT = 2;
export const WAITING_DOMAIN = 'ireevents.com';
export const PROVED_DOMAIN = 'ire.events';

interface Ask {
  at: string;
  mayAct: (viewer: Pick<Viewer, 'key' | 'manages'>) => boolean;
  card: (locale: string, zone: ReaderZone) => HubCard;
}

function runs(view: HubView): boolean {
  return view.plan === 'fixed' || (view.plan === 'enterprise' && view.setup === 'live');
}

/** What asks something of somebody now, each at the instant it stops waiting. */
export function asksOf(view: HubView): Ask[] {
  const download: Ask = {
    at: LINK_UNTIL,
    mayAct: (viewer) => viewer.key === ASKER.key,
    card: (locale, zone) => ({
      says: 'Your export is ready',
      line: `It downloads once, until ${when(LINK_UNTIL, locale, zone)}, and only for you, signed in.`,
      step: 'download',
    }),
  };
  const record: Ask = {
    at: plusDays(CLOCK.added, CHECK_DAYS),
    mayAct: (viewer) => viewer.manages,
    card: (locale, zone) => ({
      says: `${WAITING_DOMAIN} is waiting for its record`,
      line: `We check every hour until ${when(plusDays(CLOCK.added, CHECK_DAYS), locale, zone)}.`,
      step: 'seeRecord',
    }),
  };
  const run: Ask = {
    at: RUN_AT,
    mayAct: (viewer) => viewer.manages,
    card: (locale, zone) => ({
      says: `Next run · ${when(RUN_AT, locale, zone)}`,
      line: `${RUN_COUNT} events are in the next run.`,
      step: 'checkRun',
    }),
  };

  return [
    ...(view.exported === 'ready' ? [download] : []),
    ...(view.plan === 'enterprise' && view.setup === 'live' ? [record] : []),
    ...(runs(view) && view.runEvents > 0 ? [run] : []),
  ];
}

export function soonestAsk(
  asks: readonly Ask[],
  viewer: Pick<Viewer, 'key' | 'manages'>,
): Ask | null {
  return (
    asks
      .filter((ask) => ask.mayAct(viewer))
      .sort((one, other) => Date.parse(one.at) - Date.parse(other.at))[0] ?? null
  );
}

/** The hub's card: the soonest instant that asks something of the person looking, or else where the organisation stands. */
export function hubCard(
  view: HubView,
  viewer: Pick<Viewer, 'key' | 'manages'>,
  locale: string,
): HubCard {
  const ask = soonestAsk(asksOf(view), viewer);

  if (ask) return ask.card(locale, zoneFor(viewer));
  if (view.plan === 'free')
    return {
      says: 'These come with Enterprise',
      line: 'Email domains, the audit log and deleting guest data after an event. Export all data, a guest’s request and the assistant are on every plan.',
      step: 'contact',
    };
  if (view.plan === 'fixed')
    return {
      says: 'Email domains and the audit log come with Enterprise',
      line: 'Email domains and the audit log. Guests’ details are erased 365 days after an event on every plan, and on Enterprise an owner chooses how long. Export all data, a guest’s request and the assistant are on every plan.',
      step: 'contact',
    };
  if (view.plan === 'left')
    return {
      says: `${ORG} left Enterprise`,
      line: 'Email domains, the audit log and deleting guest data are switched off and kept as they were. They come back on with Enterprise.',
      step: null,
    };
  if (view.setup === 'new')
    return {
      says: 'Nothing is set up yet',
      line: `Start by proving the email domain of ${ORG}.`,
      step: 'prove',
    };

  return {
    says: 'Nothing needs your attention',
    line: `${PROVED_DOMAIN} is proved. Deleting guest data is off.`,
    step: null,
  };
}

export interface HubRow {
  page: Exclude<DataControlPage, 'hub'>;
  title: string;
  line: string;
  tag: 'ready' | 'locked' | null;
  state: string | undefined;
}

const LOCKABLE: ReadonlySet<HubRow['page']> = new Set([
  'emailDomains',
  'auditLog',
  'deleteGuestData',
]);
const FIXED_LOCKABLE: ReadonlySet<HubRow['page']> = new Set(['emailDomains', 'auditLog']);

function exportRow(view: HubView, viewer: Pick<Viewer, 'key' | 'owns'>, locale: string) {
  const asker = viewer.key === ASKER.key;

  if (view.exported === 'ready')
    return {
      line: asker
        ? `Ready until ${when(LINK_UNTIL, locale, zoneFor(viewer))}`
        : `Ready · asked by ${ASKER.name}`,
      tag: 'ready' as const,
      state: asker ? 'ex_ready' : 'ex_ready_other',
    };
  if (view.exported === 'used')
    return { line: HUB_WORDS.downloaded, tag: null, state: asker ? 'ex_used' : 'not_owner' };

  return {
    line: `Everything ${ORG} holds, in one archive`,
    tag: null,
    state: viewer.owns ? 'ex_idle' : 'not_owner',
  };
}

/** Each row's line, and the state its page opens in, so the page goes on from the hub. */
export function hubRows(
  view: HubView,
  viewer: Pick<Viewer, 'key' | 'owns'>,
  locale: string,
): { control: HubRow[]; data: HubRow[] } {
  const locked = view.plan !== 'enterprise';
  const lockable = view.plan === 'fixed' ? FIXED_LOCKABLE : LOCKABLE;
  const left = view.plan === 'left';
  const quiet = view.setup !== 'live';
  const row = (
    page: HubRow['page'],
    line: string,
    state: string | undefined,
    tag: HubRow['tag'] = null,
  ): HubRow => ({
    page,
    title: HUB_WORDS[page],
    line,
    state,
    tag: locked && lockable.has(page) ? 'locked' : tag,
  });
  const exported = exportRow(view, viewer, locale);
  const domains = left
    ? row(
        'emailDomains',
        `${PROVED_DOMAIN} kept as it was · ${WAITING_DOMAIN} kept as it was`,
        'ed_downgraded',
      )
    : locked
      ? row('emailDomains', `Prove your domain and limit its accounts to ${ORG}`, 'ed_locked')
      : view.setup === 'new'
        ? row('emailDomains', 'No domains yet', 'ed_empty')
        : view.setup === 'quiet'
          ? row('emailDomains', `${PROVED_DOMAIN} proved`, 'oo_off')
          : row(
              'emailDomains',
              `${PROVED_DOMAIN} proved · ${WAITING_DOMAIN} waiting for the record`,
              undefined,
            );
  const next = when(RUN_AT, locale, zoneFor(viewer));
  const guestData = left
    ? row('deleteGuestData', '90 days and 1 held event, kept as they were', 'rt_downgraded')
    : view.plan === 'fixed'
      ? view.runEvents === 0
        ? row('deleteGuestData', `After 365 days · next run ${next}, no events`, 'rt_fixed_empty')
        : row(
            'deleteGuestData',
            `After 365 days · next run ${next}, ${view.runEvents} events`,
            'rt_fixed',
          )
      : locked
        ? row('deleteGuestData', 'Erase guests’ details on time after each event', 'rt_locked')
        : quiet
          ? row('deleteGuestData', 'Off', 'rt_off')
          : view.runEvents === 0
            ? row('deleteGuestData', `After 90 days · next run ${next}, no events`, 'rt_on_empty')
            : row(
                'deleteGuestData',
                `After 90 days · next run ${next}, ${view.runEvents} events`,
                'rt_held',
              );

  return {
    control: [
      domains,
      row('auditLog', 'Who did what, for 365 days', locked ? 'locked' : undefined),
    ],
    data: [
      row('export', exported.line, exported.state, exported.tag),
      guestData,
      row('guestRequest', 'Export or erase everything held on one guest', undefined),
    ],
  };
}

/** Which person a state is drawn for: some imply Julien, an admin, whoever the link names. */
export function dataControlViewerKey(
  page: DataControlPage,
  as: string | null,
  state: string,
): string | null {
  if (page === 'emailDomains' && state === 'oo_not_owner') return VIEWERS.julien.key;
  if (page === 'export' && (state === 'ex_ready_other' || state === 'not_owner'))
    return VIEWERS.julien.key;
  if (page === 'deleteGuestData' && AS_ADMIN.includes(state)) return VIEWERS.julien.key;
  if (page === 'hub' && ASSISTANT_AS_ADMIN.includes(state)) return VIEWERS.julien.key;

  return as;
}

export type PageLinks = readonly { name: string; states: readonly DemoLink[] }[];

export function linkTo(
  page: DataControlPage,
  state: string | undefined,
  name: string,
  viewer: Viewer = VIEWERS.folake,
): DemoLink {
  return { to: dataControlPath(page, viewer, state), name };
}
