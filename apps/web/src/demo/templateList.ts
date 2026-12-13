import { LOCALE } from './budget.ts';
import { type DemoGroup, type Viewer, type ViewerKey, budgetAt } from './budgetSample.ts';
import { TEMPLATE_LIST_WORDS as W } from './templateListWords.ts';
import { NAME_MOST } from './templates.ts';

export const TEMPLATE_LIST_STATES: readonly string[] = [
  'templates',
  'templates_empty',
  'templates_loading',
  'templates_failed',
  'rename',
  'rename_taken',
  'rename_offline',
  'rename_refused',
  'delete',
  'delete_offline',
  'deleted',
  'deleted_last',
  'gone_elsewhere',
  'no_longer_yours',
  'event_gone',
];

export interface SavedTemplate {
  id: string;
  name: string;
  costs: number;
  currency: 'GBP' | 'EUR';
  /** Who saved it, recorded from sc-2016 on; null for one saved before, or by someone who has left. */
  savedBy: ViewerKey | null;
}

export const SAVED_TEMPLATES: readonly SavedTemplate[] = [
  { id: 'london', name: 'Wedding, London', costs: 9, currency: 'GBP', savedBy: 'ana' },
  { id: 'summer', name: 'Summer party', costs: 8, currency: 'GBP', savedBy: 'folake' },
  { id: 'lisbon', name: 'Wedding, Lisbon', costs: 11, currency: 'EUR', savedBy: null },
];

export function templateLine(template: SavedTemplate): string {
  return W.costsIn(template.costs, template.currency);
}

export function mayChange(viewer: Viewer, template: SavedTemplate): boolean {
  if (viewer.role === 'Owner' || viewer.role === 'Admin') return true;
  if (viewer.role === 'Lead') return template.savedBy === viewer.key;

  return false;
}

export function seesLeadLine(viewer: Viewer): boolean {
  return viewer.role !== 'Owner' && viewer.role !== 'Admin';
}

/** What the sample server holds that the page, loaded earlier, does not know. */
export interface Server {
  gone: readonly string[];
  forbidden: readonly string[];
  /** The caller is no longer on the event: the same 404 as a deleted template (sc-29912). */
  eventGone: boolean;
  /** Another refusal's own sentence, the problem's detail (RFC 9457 §3.1.4). */
  refusal: string | null;
}

export const PLAIN_SERVER: Server = { gone: [], forbidden: [], eventGone: false, refusal: null };

export type Answer = 'ok' | 'taken' | 'gone' | 'forbidden' | 'eventGone' | 'refused';

/** The answer a rename (with its name) or a delete (without) gets. A template's own name is never taken by itself. */
export function answerTo(
  server: Server,
  templates: readonly SavedTemplate[],
  id: string,
  name: string | null = null,
): Answer {
  if (server.eventGone) return 'eventGone';
  if (server.gone.includes(id)) return 'gone';
  if (server.forbidden.includes(id)) return 'forbidden';
  if (server.refusal != null) return 'refused';
  if (name != null && nameTakenBy(name, templates, id)) return 'taken';

  return 'ok';
}

export function nameTakenBy(
  name: string,
  templates: readonly SavedTemplate[],
  own: string,
): boolean {
  const typed = name.trim().toLocaleLowerCase(LOCALE);

  return templates.some((one) => one.id !== own && one.name.toLocaleLowerCase(LOCALE) === typed);
}

export type RenameProblem = 'blank' | 'long' | 'taken';

export function renameCheck(name: string, current: string): RenameProblem | 'unchanged' | null {
  const typed = name.trim();
  if (typed === '') return 'blank';
  if ([...typed].length > NAME_MOST) return 'long';
  if (typed === current) return 'unchanged';

  return null;
}

export type Phase = 'list' | 'loading' | 'failed';
export type Opened = { kind: 'rename' | 'delete'; id: string } | null;
export type Told =
  | { kind: 'deleted'; name: string }
  | { kind: 'gone' }
  | { kind: 'forbidden' }
  | { kind: 'eventGone' }
  | null;

export interface Start {
  phase: Phase;
  templates: readonly SavedTemplate[];
  server: Server;
  opened: Opened;
  told: Told;
  typed: string | null;
  problem: RenameProblem | null;
  failed: 'offline' | 'refused' | null;
}

const PLAN_REFUSAL = 'The organisation’s plan does not include this.';

export function startOf(state: string): Start {
  const base: Start = {
    phase: 'list',
    templates: SAVED_TEMPLATES,
    server: PLAIN_SERVER,
    opened: null,
    told: null,
    typed: null,
    problem: null,
    failed: null,
  };
  const london = SAVED_TEMPLATES[0]?.name ?? '';
  const without = SAVED_TEMPLATES.filter((one) => one.id !== 'london');

  switch (state) {
    case 'templates_empty':
      return { ...base, templates: [] };
    case 'templates_loading':
      return { ...base, phase: 'loading' };
    case 'templates_failed':
      return { ...base, phase: 'failed' };
    case 'rename':
      return { ...base, opened: { kind: 'rename', id: 'london' } };
    case 'rename_taken':
      return {
        ...base,
        opened: { kind: 'rename', id: 'london' },
        typed: 'summer party',
        problem: 'taken',
      };
    case 'rename_offline':
      return {
        ...base,
        opened: { kind: 'rename', id: 'london' },
        typed: 'Wedding in London',
        failed: 'offline',
      };
    case 'rename_refused':
      return {
        ...base,
        server: { ...PLAIN_SERVER, refusal: PLAN_REFUSAL },
        opened: { kind: 'rename', id: 'london' },
        typed: 'Wedding in London',
        failed: 'refused',
      };
    case 'delete':
      return { ...base, opened: { kind: 'delete', id: 'london' } };
    case 'delete_offline':
      return { ...base, opened: { kind: 'delete', id: 'london' }, failed: 'offline' };
    case 'deleted':
      return { ...base, templates: without, told: { kind: 'deleted', name: london } };
    case 'deleted_last':
      return { ...base, templates: [], told: { kind: 'deleted', name: london } };
    case 'gone_elsewhere':
      return {
        ...base,
        server: { ...PLAIN_SERVER, gone: ['summer'] },
        opened: { kind: 'rename', id: 'summer' },
        typed: 'Summer party, garden',
      };
    case 'no_longer_yours':
      return {
        ...base,
        server: { ...PLAIN_SERVER, forbidden: ['summer'] },
        opened: { kind: 'delete', id: 'summer' },
      };
    case 'event_gone':
      return {
        ...base,
        server: { ...PLAIN_SERVER, eventGone: true },
        opened: { kind: 'rename', id: 'london' },
        typed: 'Wedding in London',
      };
    default:
      return base;
  }
}

export function refusalOf(server: Server): string {
  return server.refusal ?? PLAN_REFUSAL;
}

export function toldLine(told: NonNullable<Told>): string {
  switch (told.kind) {
    case 'deleted':
      return W.deleted(told.name);
    case 'gone':
      return W.alreadyDeleted;
    case 'forbidden':
      return W.noLonger;
    case 'eventGone':
      return W.eventGone;
  }
}

const at = (state: string, name: string, extra: Record<string, string> = {}) => ({
  to: budgetAt(state, extra),
  name: `${name} (${state})`,
});

export const TEMPLATE_LIST_PAGES: readonly DemoGroup[] = [
  {
    name: 'Templates: rename or delete a saved template (sc-2016)',
    states: [
      at('templates', 'An Owner: every template, each with Rename and Delete'),
      at('templates', 'A Lead: the line, and Rename and Delete on hers alone', { as: 'ana' }),
      at('templates_empty', 'No templates yet'),
      at('templates_loading', 'Loading'),
      at('templates_failed', 'Did not load, Try again'),
      at('rename', 'Rename, holding its name'),
      at('rename_taken', 'Rename to a name another template has'),
      at('rename_offline', 'Rename, no answer: kept, Save again'),
      at('rename_refused', 'Rename, another refusal: the API’s sentence'),
      at('delete', 'Delete, opening on Cancel'),
      at('delete_offline', 'Delete, no answer: Delete template again'),
      at('deleted', 'Deleted: the status line'),
      at('deleted_last', 'The last one deleted: the empty line under it'),
      at('gone_elsewhere', 'Save on a template deleted elsewhere'),
      at('no_longer_yours', 'Delete after losing the right: 403'),
      at('event_gone', 'Save once no longer on the event: 404'),
      at('start_deleted', 'Start from, its template deleted elsewhere'),
    ],
  },
];
