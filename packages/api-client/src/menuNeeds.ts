import { type DishAllergen, type DishDiet, DISH_ALLERGENS, DISH_DIETS } from './dishes.ts';

export type MenuNeed = { kind: 'allergen'; code: DishAllergen } | { kind: 'diet'; code: DishDiet };

/** A course against one need: the dishes guests can choose that suit it, or whether the one dish everyone gets does. */
export type NeedCourse =
  | { course: string; name: string; answer: 'choose'; suits: number }
  | { course: string; name: string; answer: 'same'; dish: string; suits: boolean };

export interface MenuNeedRow {
  need: MenuNeed;
  count: number;
  names: string[] | null;
  courses: NeedCourse[];
}

export interface OtherNeeds {
  count: number;
  people: { name: string; words: string[] }[] | null;
}

export interface MenuNeeds {
  coming: number;
  /** False without guests.manage: every `names` and `people` is null. */
  names: boolean;
  rows: MenuNeedRow[];
  other: OtherNeeds | null;
}

const record = (raw: unknown): Record<string, unknown> =>
  typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
const num = (raw: unknown): number => (typeof raw === 'number' ? raw : 0);
const str = (raw: unknown): string => (typeof raw === 'string' ? raw : '');
const list = (raw: unknown): unknown[] => (Array.isArray(raw) ? raw : []);
const strings = (raw: unknown): string[] =>
  list(raw).filter((one): one is string => typeof one === 'string');

function asNeed(kind: unknown, code: unknown): MenuNeed | null {
  const allergen = DISH_ALLERGENS.find((one) => one === code);
  const diet = DISH_DIETS.find((one) => one === code);

  if (kind === 'allergen' && allergen != null) return { kind, code: allergen };
  if (kind === 'diet' && diet != null) return { kind, code: diet };

  return null;
}

function asCourse(raw: unknown): NeedCourse {
  const one = record(raw);
  const named = { course: str(one.course), name: str(one.name) };

  return one.answer === 'same'
    ? { ...named, answer: 'same', dish: str(one.dish), suits: one.suits === true }
    : { ...named, answer: 'choose', suits: num(one.suits) };
}

export function asMenuNeeds(raw: unknown): MenuNeeds | null {
  const one = record(raw);
  if (typeof one.coming !== 'number' || !Array.isArray(one.rows)) return null;
  const other = one.other == null ? null : record(one.other);

  return {
    coming: one.coming,
    names: one.names === true,
    rows: one.rows.flatMap((sent): MenuNeedRow[] => {
      const row = record(sent);
      const need = asNeed(row.kind, row.code);

      return need == null
        ? []
        : [
            {
              need,
              count: num(row.count),
              names: Array.isArray(row.names) ? strings(row.names) : null,
              courses: list(row.courses).map(asCourse),
            },
          ];
    }),
    other:
      other == null
        ? null
        : {
            count: num(other.count),
            people: Array.isArray(other.people)
              ? other.people.map((sent) => {
                  const person = record(sent);

                  return { name: str(person.name), words: strings(person.words) };
                })
              : null,
          },
  };
}
