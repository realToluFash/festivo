import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ApiError,
  type AgainstPlan,
  type EventBudget,
  type EventPayers,
  type EventQuotes,
  asAgainstPlan,
  asEventBudget,
  asEventPayers,
  asEventQuotes,
} from '@soirely/api-client';

/** An event's budget as last received, so the Budget tab stays readable with no connection, with its age (sc-93). */
export interface BudgetFigures {
  budget: EventBudget;
  plan: AgainstPlan;
  quotes: EventQuotes;
  /** Who is paying (sc-30200), from the same moment as the rest, so the tab's row and the payers' view never disagree with it. */
  payers: EventPayers;
  /** When the figures were received: the time and age the strip says. */
  at: string;
}

const PREFIX = 'budget.figures.';
const keyOf = (eventId: string) => `${PREFIX}${eventId}`;

export async function keepFigures(
  eventId: string,
  organisationId: string,
  figures: BudgetFigures,
): Promise<void> {
  await AsyncStorage.setItem(keyOf(eventId), JSON.stringify({ ...figures, organisationId })).catch(
    () => {},
  );
}

export async function keptFigures(eventId: string): Promise<BudgetFigures | null> {
  const raw = await AsyncStorage.getItem(keyOf(eventId)).catch(() => null);
  if (raw == null) return null;
  let value: {
    budget?: unknown;
    plan?: unknown;
    quotes?: unknown;
    payers?: unknown;
    at?: unknown;
  } | null;
  try {
    value = JSON.parse(raw) as typeof value;
  } catch {
    return null;
  }
  if (
    value == null ||
    value.payers == null ||
    typeof value.at !== 'string' ||
    Number.isNaN(Date.parse(value.at))
  )
    return null;

  return {
    budget: asEventBudget(value.budget),
    plan: asAgainstPlan(value.plan),
    quotes: asEventQuotes(value.quotes),
    payers: asEventPayers(value.payers),
    at: value.at,
  };
}

/** On losing `budget.read` on the event, or the event itself: nothing from its budget stays on a device that can no longer read it (GDPR Art. 5(1)(c) and (e)). */
export async function forgetFigures(eventId: string): Promise<void> {
  await AsyncStorage.removeItem(keyOf(eventId)).catch(() => {});
}

/** On sign-out: every event's figures go. */
export async function forgetAllFigures(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  const kept = keys.filter((key) => key.startsWith(PREFIX));
  if (kept.length > 0) await AsyncStorage.multiRemove(kept).catch(() => {});
}

interface Reader {
  id: string;
  permissions: readonly string[];
}

/** At each read of the person's organisations: the figures of an event they can no longer read go, whether or not its page is opened again. */
export async function pruneFigures(
  organisations: readonly Reader[],
  readEvent: (eventId: string) => Promise<Pick<Reader, 'permissions'>>,
): Promise<void> {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await Promise.all(
    keys
      .filter((key) => key.startsWith(PREFIX))
      .map(async (key) => {
        const eventId = key.slice(PREFIX.length);
        if (!(await stillRead(eventId, organisations, readEvent))) await forgetFigures(eventId);
      }),
  );
}

async function stillRead(
  eventId: string,
  organisations: readonly Reader[],
  readEvent: (eventId: string) => Promise<Pick<Reader, 'permissions'>>,
): Promise<boolean> {
  const raw = await AsyncStorage.getItem(keyOf(eventId)).catch(() => null);
  let organisationId: unknown = null;
  try {
    organisationId = (JSON.parse(raw ?? 'null') as { organisationId?: unknown } | null)
      ?.organisationId;
  } catch {
    return false;
  }
  const membership = organisations.find((one) => one.id === organisationId);
  if (membership == null) return false;
  if (membership.permissions.includes('budget.read')) return true;

  return readEvent(eventId).then(
    (event) => event.permissions.includes('budget.read'),
    (error: unknown) =>
      !(
        error instanceof ApiError &&
        (error.problem.status === 403 || error.problem.status === 404)
      ),
  );
}
