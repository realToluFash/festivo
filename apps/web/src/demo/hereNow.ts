import { demoWords } from './demoWords.ts';
import { type Party, type Plan, type Reply, membersOf } from './seating.ts';

/** sc-221637: somebody the door has let in. `party` ties together the people who came as one. */
export interface Arrival {
  name: string;
  at: string;
  party: string;
  group: string | null;
  reply: Reply;
  notComing?: true;
  unnamed?: true;
}

export type HereLang = 'en' | 'es' | 'fr' | 'pt';

/** What another device does a few seconds after the page opens. */
export type HereLive =
  | { kind: 'arrives'; who: Arrival }
  | { kind: 'seated'; name: string; table: string; chair: number };

export interface Here {
  /** In the order the open group keeps: whoever came since goes last. */
  arrivals: readonly Arrival[];
  lang: HereLang;
  offline: boolean;
  live: HereLive | null;
}

/** The headings l10n settled (#222100); the arrival lines are Check-in's own. */
export const HERE_WORDS: Readonly<Record<HereLang, { heading: string; arrived: string }>> = {
  en: { heading: 'Here now · {{n}}', arrived: 'Arrived at {{time}}' },
  es: { heading: 'Ya en el evento · {{n}}', arrived: 'Llegada: {{time}}' },
  fr: { heading: 'Déjà sur place · {{n}}', arrived: 'Arrivée à {{time}}' },
  pt: { heading: 'Já no local · {{n}}', arrived: 'Chegada: {{time}}' },
};

export const NOT_WAITING = '{{name}} is not coming or is off the list, so they can’t have a seat.';
export const HAS_SEAT = '{{name}} is at {{table}}, seat {{n}}.';

const { filled } = demoWords(HERE_WORDS.en);

export function hereSaid(
  lang: HereLang,
  word: 'heading' | 'arrived',
  slots: Record<string, string | number>,
): string {
  return filled(HERE_WORDS[lang][word], slots);
}

const PICK = 'here:';

export const herePick = (name: string): string => `${PICK}${name}`;

export function inArrivalOrder(arrivals: readonly Arrival[]): Arrival[] {
  return arrivals
    .map((one, index) => ({ one, index }))
    .sort(
      (a, b) =>
        a.one.at.localeCompare(b.one.at) ||
        a.one.name.localeCompare(b.one.name) ||
        a.index - b.index,
    )
    .map(({ one }) => one);
}

function seatedNames(plan: Plan): Set<string> {
  return new Set(
    plan.items.flatMap((item) =>
      item.chairs.flatMap((chair) =>
        chair.state === 'taken' && chair.who != null ? [chair.who] : [],
      ),
    ),
  );
}

type Holds = { plan: Plan; tray: readonly Party[]; here?: Here | undefined };

/** Nobody while nobody has a seat: free seating must not read as a list of faults. */
export function hereNow({ plan, here }: Holds): Arrival[] {
  if (here == null) return [];
  const seated = seatedNames(plan);

  return seated.size === 0 ? [] : here.arrivals.filter(({ name }) => !seated.has(name));
}

/** A pick in Here now: the person pressed, then whoever came with them and is here and unseated too. */
export function hereParty(ui: Holds, name: string): Party | null {
  const waiting = hereNow(ui);
  const lead = waiting.find((one) => one.name === name);

  if (lead == null) return null;
  const others = waiting.filter((one) => one !== lead && one.party === lead.party);
  const nameless = others.filter((one) => one.unnamed === true);

  return {
    id: herePick(name),
    name,
    companions: [...others.filter((one) => one.unnamed !== true), ...nameless].map(
      (one) => one.name,
    ),
    group: lead.group,
    reply: lead.reply,
    ...(nameless.length > 0 && { unnamed: nameless.length }),
  };
}

/** Who a pick would seat, from either list. */
export function pickedParty(ui: Holds, id: string | null): Party | null {
  if (id == null) return null;

  return id.startsWith(PICK)
    ? hereParty(ui, id.slice(PICK.length))
    : (ui.tray.find((one) => one.id === id) ?? null);
}

function leftOf(party: Party, gone: ReadonlySet<string>): Party[] {
  const members = membersOf(party);
  const { unnamed = 0, ...plain } = party;
  const firstNameless = party.companions.length - unnamed;
  const stays = party.companions.filter((name) => !gone.has(name));

  if (!members.some((name) => gone.has(name))) return [party];
  const nameless = party.companions.filter((name, at) => at >= firstNameless && !gone.has(name));
  const left = {
    ...plain,
    companions: stays,
    ...(nameless.length > 0 && { unnamed: nameless.length }),
  };

  if (party.behind === true || gone.has(party.name))
    return stays.length === 0 ? [] : [{ ...left, behind: true }];
  return [left];
}

/** Without a seat once these people have one: the rest of their party still waits. */
export function trayWithout(tray: readonly Party[], names: readonly string[]): Party[] {
  const gone = new Set(names);

  return tray.flatMap((party) => leftOf(party, gone));
}

/** Without a seat never lists a guest who replied Not coming, and a freed guest keeps the reply they gave. */
export function withReplies<T extends Holds & { tray: Party[] }>(ui: T): T {
  const { here } = ui;

  if (here == null) return ui;
  let touched = false;
  const tray = ui.tray.flatMap((party) => {
    const one = here.arrivals.find(({ name }) => party.id === `back-${name}`);

    if (one == null || (one.notComing !== true && one.reply === party.reply)) return [party];
    touched = true;
    return one.notComing === true ? [] : [{ ...party, reply: one.reply, group: one.group }];
  });

  return touched ? { ...ui, tray } : ui;
}

/** Somebody let in while Seating is open joins the end; a walk-in joins Without a seat too, as No reply. */
export function letIn<T extends Holds & { tray: Party[] }>(ui: T, who: Arrival): T {
  if (ui.here == null || ui.here.arrivals.some(({ name }) => name === who.name)) return ui;
  const listed = ui.tray.some((party) => membersOf(party).includes(who.name));

  return {
    ...ui,
    here: { ...ui.here, arrivals: [...ui.here.arrivals, who] },
    tray:
      listed || who.notComing === true
        ? ui.tray
        : [
            ...ui.tray,
            { id: who.party, name: who.name, companions: [], group: who.group, reply: who.reply },
          ],
  };
}

export function takenAt(plan: Plan, table: string, chair: number, name: string): Plan {
  return {
    ...plan,
    items: plan.items.map((item) =>
      item.id !== table
        ? item
        : {
            ...item,
            chairs: item.chairs.map((one, index) =>
              index === chair ? { state: 'taken' as const, who: name } : one,
            ),
          },
    ),
  };
}

/** What the other device did, landing on the open page: the view, the tab and a pick that still stands are kept. */
export function landed<
  T extends Holds & { tray: Party[]; picked: string | null; bar: unknown; pop: unknown },
>(ui: T): T {
  const { here } = ui;
  const live = here?.live;

  if (here == null || live == null) return ui;
  const settled = { ...ui, here: { ...here, live: null } };

  if (live.kind === 'arrives') return letIn(settled, live.who);
  const next = {
    ...settled,
    plan: takenAt(ui.plan, live.table, live.chair, live.name),
    tray: trayWithout(ui.tray, [live.name]),
  };

  return next.picked != null &&
    pickedParty(next, next.picked) == null &&
    pickedParty(ui, ui.picked) != null
    ? { ...next, picked: null, bar: null, pop: null }
    : next;
}
