import type {
  GuestCondition,
  GuestMessageChannel,
  SavedAudience,
  ShownCondition,
} from '@soirely/api-client';
import { asCondition, conditionKey, foldedName, sendWithoutOf } from '@soirely/domain';

export type Channel = GuestMessageChannel;
/** Somebody in the party can still choose a meal (sc-216614). The API has no such condition yet. */
export interface MealPending {
  type: 'mealPending';
}
export const MEAL_PENDING: MealPending = { type: 'mealPending' };
export type Condition = GuestCondition | MealPending;
export interface Saved extends Omit<SavedAudience, 'conditions'> {
  conditions: readonly (ShownCondition | MealPending)[];
}

export const CHANNELS: readonly Channel[] = ['email', 'sms', 'whatsapp'];

export type Standing = 'coming' | 'maybe' | 'notComing' | 'noReply' | 'notYetInvited';

export const STANDINGS: readonly Standing[] = [
  'coming',
  'maybe',
  'notComing',
  'noReply',
  'notYetInvited',
];

export interface Person {
  id: string;
  name: string;
  standing: Standing;
  group: string | null;
  email: string | null;
  emailStopped: boolean;
  mobile: boolean;
  whatsApp: boolean;
  greetAs: string | null;
  language: 'en' | 'es' | 'fr' | 'pt';
  companions: number;
  /** Added at the door: counted in the event's totals, with no page to write to. */
  walkIn: boolean;
  /** Replied for a party in which somebody can still choose a meal. */
  mealPending?: boolean;
}

export type To =
  | { kind: 'preset'; preset: 'all' | Standing }
  | { kind: 'saved'; id: string }
  | { kind: 'chosen'; ids: readonly string[] }
  | { kind: 'filter'; conditions: readonly Condition[] };

export const EVERYONE: To = { kind: 'preset', preset: 'all' };

export interface Totals {
  guests: number;
  people: number;
  notYetInvited: number;
}

export function totalsOf(event: readonly Person[]): Totals {
  return {
    guests: event.length,
    people: event.reduce((sum, person) => sum + 1 + person.companions, 0),
    notYetInvited: event.filter((person) => !person.walkIn && person.standing === 'notYetInvited')
      .length,
  };
}

export function hasNoConditionYet(to: To): boolean {
  return to.kind === 'filter' && to.conditions.length === 0;
}

export function invitationReach(event: readonly Person[], missed: readonly string[]) {
  const invited = withPages(event).filter((person) => person.standing !== 'notYetInvited');

  return {
    count: invited.filter((person) => !missed.includes(person.id)).length,
    total: invited.length,
  };
}

export function withPages(event: readonly Person[]): Person[] {
  return event.filter((person) => !person.walkIn);
}

export function meets(person: Person, condition: Condition): boolean {
  switch (condition.type) {
    case 'replied':
      return ['coming', 'maybe', 'notComing'].includes(person.standing);
    case 'notReplied':
      return person.standing === 'noReply';
    case 'coming':
      return person.standing === 'coming';
    case 'notComing':
      return person.standing === 'notComing';
    case 'notSure':
      return person.standing === 'maybe';
    case 'invited':
      return person.standing !== 'notYetInvited';
    case 'notInvited':
      return person.standing === 'notYetInvited';
    case 'hasEmail':
      return person.email != null;
    case 'hasMobile':
      return person.mobile;
    case 'mealPending':
      return person.mealPending === true;
    case 'inGroup':
      return person.group === condition.groupId;
  }
}

export function keyOf(condition: Condition): string {
  return condition.type === 'mealPending' ? condition.type : conditionKey(condition);
}

export function asksMeals(conditions: readonly Condition[]): boolean {
  return conditions.some((one) => one.type === 'mealPending');
}

/** The app's rules for names take the API's audiences, which cannot hold every condition here. */
export function namesOf(saved: readonly Saved[]): SavedAudience[] {
  return saved.map(({ id, name }) => ({ id, name, conditions: [] }));
}

/** With no condition nobody matches, as in the app: an empty filter is never everyone. */
export function matchingAll(event: readonly Person[], conditions: readonly Condition[]): Person[] {
  return conditions.length === 0
    ? []
    : withPages(event).filter((person) => conditions.every((one) => meets(person, one)));
}

export function conditionsOf(to: To, saved: readonly Saved[]): readonly Condition[] {
  if (to.kind === 'filter') return to.conditions;
  if (to.kind !== 'saved') return [];

  return (
    saved
      .find((one) => one.id === to.id)
      ?.conditions.map((one) => (one.type === 'mealPending' ? one : asCondition(one))) ?? []
  );
}

export function audienceOf(event: readonly Person[], to: To, saved: readonly Saved[]): Person[] {
  if (to.kind === 'preset')
    return withPages(event).filter(
      (person) => to.preset === 'all' || person.standing === to.preset,
    );
  if (to.kind === 'chosen') return withPages(event).filter((person) => to.ids.includes(person.id));

  return matchingAll(event, conditionsOf(to, saved));
}

/** The one guest ticked by hand, found by id as two may share a name. A group or a filter that matches one guest is not that. */
export function chosenAlone(event: readonly Person[], to: To): Person | null {
  if (to.kind !== 'chosen' || new Set(to.ids).size !== 1) return null;

  return audienceOf(event, to, [])[0] ?? null;
}

export function presetCounts(event: readonly Person[]): Record<'all' | Standing, number> {
  const count = (preset: 'all' | Standing) =>
    audienceOf(event, { kind: 'preset', preset }, []).length;

  return {
    all: count('all'),
    coming: count('coming'),
    maybe: count('maybe'),
    notComing: count('notComing'),
    noReply: count('noReply'),
    notYetInvited: count('notYetInvited'),
  };
}

export function sameTo(a: To, b: To): boolean {
  if (a.kind === 'preset' && b.kind === 'preset') return a.preset === b.preset;
  if (a.kind === 'saved' && b.kind === 'saved') return a.id === b.id;
  if (a.kind === 'chosen' && b.kind === 'chosen')
    return a.ids.length === b.ids.length && a.ids.every((id) => b.ids.includes(id));

  if (a.kind !== 'filter' || b.kind !== 'filter') return false;
  const keys = new Set(a.conditions.map(keyOf));

  return (
    a.conditions.length === b.conditions.length && b.conditions.every((one) => keys.has(keyOf(one)))
  );
}

export function withCondition(
  conditions: readonly Condition[],
  condition: Condition,
): readonly Condition[] {
  return conditions.some((one) => keyOf(one) === keyOf(condition))
    ? conditions
    : [...conditions, condition];
}

export function withoutCondition(
  conditions: readonly Condition[],
  condition: Condition,
): readonly Condition[] {
  return conditions.filter((one) => keyOf(one) !== keyOf(condition));
}

/** A tick the search hides stays ticked: only the pressed guest changes. */
export function toggled(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id];
}

export function found(people: readonly Person[], typed: string): readonly Person[] {
  const sought = foldedName(typed);

  return sought === ''
    ? people
    : people.filter(
        (person) =>
          foldedName(person.name).includes(sought) ||
          person.email?.toLowerCase().includes(sought) === true,
      );
}

export type Reason = 'noEmail' | 'emailStopped' | 'noMobile' | 'notAgreed' | 'noEmailOrPhone';

export interface PageOnly {
  person: Person;
  reasons: readonly Reason[];
}

export interface Plan {
  people: number;
  email: readonly Person[];
  sms: readonly Person[];
  whatsapp: readonly Person[];
  insteadOfSms: number;
  pageOnly: readonly PageOnly[];
}

export function emailReason(person: Person): Reason | null {
  if (person.email == null) return 'noEmail';

  return person.emailStopped ? 'emailStopped' : null;
}

function reasonsOf(person: Person, channels: readonly Channel[]): readonly Reason[] {
  const paid = channels.includes('sms') || channels.includes('whatsapp');
  const email = channels.includes('email') ? emailReason(person) : null;
  if (email === 'noEmail' && paid && !person.mobile) return ['noEmailOrPhone'];

  const phone: Reason | null = !paid ? null : person.mobile ? 'notAgreed' : 'noMobile';

  return [email, phone].filter((reason) => reason != null);
}

/** Who gets which notice, before credits: WhatsApp where they agreed to it and it is ticked, else SMS. */
export function planOf(audience: readonly Person[], channels: readonly Channel[]): Plan {
  const ticked = (channel: Channel) => channels.includes(channel);
  const email = audience.filter((person) => ticked('email') && emailReason(person) == null);
  const agreed = audience.filter((person) => person.mobile && person.whatsApp);
  const whatsapp = ticked('whatsapp') ? agreed : [];
  const sms = audience.filter(
    (person) => ticked('sms') && person.mobile && !whatsapp.includes(person),
  );
  const told = new Set([...email, ...sms, ...whatsapp]);

  return {
    people: audience.length,
    email,
    sms,
    whatsapp,
    insteadOfSms: ticked('sms') && ticked('whatsapp') ? agreed.length : 0,
    pageOnly: audience
      .filter((person) => !told.has(person))
      .map((person) => ({ person, reasons: reasonsOf(person, channels) })),
  };
}

export interface Excluded {
  noMobile: number;
  notAgreed: number;
}

/** Why the ticked paid channels plan fewer notices than the audience has guests. */
export function excludedFrom(audience: readonly Person[], channels: readonly Channel[]): Excluded {
  const paid = channels.includes('sms') || channels.includes('whatsapp');

  return {
    noMobile: paid ? audience.filter((person) => !person.mobile).length : 0,
    notAgreed:
      channels.includes('whatsapp') && !channels.includes('sms')
        ? audience.filter((person) => person.mobile && !person.whatsApp).length
        : 0,
  };
}

export const CREDITS_EACH = 1;

export interface Notice<One = Person> {
  person: One;
  channel: 'sms' | 'whatsapp';
}

export interface Coverage<One = Person> {
  used: number;
  goes: readonly Notice<One>[];
  waits: readonly Notice<One>[];
}

/** Credits are tried guest by guest in the order they were added, across both paid channels. */
export function coverageOf<One>(
  plan: Readonly<Record<Notice['channel'], readonly One[]>>,
  balance: number,
  added: readonly One[],
): Coverage<One> {
  const goes: Notice<One>[] = [];
  const waits: Notice<One>[] = [];
  let left = balance;

  for (const person of added) {
    const channel = plan.whatsapp.includes(person)
      ? 'whatsapp'
      : plan.sms.includes(person)
        ? 'sms'
        : null;
    if (channel == null) continue;
    if (left >= CREDITS_EACH) {
      left -= CREDITS_EACH;
      goes.push({ person, channel });
    } else waits.push({ person, channel });
  }

  return { used: balance - left, goes, waits };
}

export interface Check {
  people: number;
  plan: Plan;
  coverage: Coverage;
  after: number;
  smsWaits: number;
  whatsAppWaits: number;
  nobodyYet: boolean;
  emailGoes: boolean;
  without: ReturnType<typeof sendWithoutOf>;
}

export function checkOf(
  audience: readonly Person[],
  channels: readonly Channel[],
  balance: number,
  added: readonly Person[],
): Check {
  const plan = planOf(audience, channels);
  const coverage = coverageOf(plan, balance, added);
  const waiting = (channel: Notice['channel']) =>
    coverage.waits.filter((notice) => notice.channel === channel).length;
  const smsWaits = waiting('sms');
  const whatsAppWaits = waiting('whatsapp');

  return {
    people: audience.length,
    plan,
    coverage,
    after: balance - coverage.used,
    smsWaits,
    whatsAppWaits,
    nobodyYet: coverage.waits.length > 0 && coverage.goes.length === 0 && plan.email.length === 0,
    emailGoes: coverage.waits.length > 0 && plan.email.length > 0,
    without: sendWithoutOf({ textsHeld: smsWaits, whatsAppHeld: whatsAppWaits }, channels),
  };
}

const NAMED = 2;

/** The names over See all: where the guests are left out for different reasons, one for each. */
export function examplesOf(
  pageOnly: readonly PageOnly[],
  first: readonly string[] = [],
): readonly PageOnly[] {
  const rank = ({ person }: PageOnly) => {
    const at = first.indexOf(person.name);

    return at < 0 ? first.length : at;
  };
  const inOrder = [...pageOnly].sort((a, b) => rank(a) - rank(b));
  const reasons = new Set<string>();
  const oneEach = inOrder.filter(({ reasons: why }) => {
    const key = why.join();
    if (reasons.has(key)) return false;
    reasons.add(key);

    return true;
  });
  const picked = [...oneEach, ...inOrder.filter((one) => !oneEach.includes(one))].slice(0, NAMED);

  return inOrder.filter((one) => picked.includes(one));
}

export function namesShown(pageOnly: readonly PageOnly[], all: boolean, first: readonly string[]) {
  return all || pageOnly.length <= NAMED ? pageOnly : examplesOf(pageOnly, first);
}

export type Previewed =
  | { kind: 'email' }
  | { kind: 'reason'; reason: Reason; pageOnly: boolean }
  | { kind: 'pageOnly' }
  | { kind: 'none' };

/** What stands under What Soirely sends for one guest. A paid notice that waits for credits is still planned. */
export function previewOf(person: Person, channels: readonly Channel[]): Previewed {
  const plan = planOf([person], channels);
  const paid = plan.sms.length + plan.whatsapp.length > 0;
  if (channels.length === 0) return { kind: 'pageOnly' };
  if (!channels.includes('email')) return paid ? { kind: 'none' } : { kind: 'pageOnly' };
  const reason = emailReason(person);

  return reason == null ? { kind: 'email' } : { kind: 'reason', reason, pageOnly: !paid };
}

export function isBlank(words: string): boolean {
  return words.trim() === '';
}
