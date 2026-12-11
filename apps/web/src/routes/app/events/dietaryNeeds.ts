import type { EventMenu, MenuNeeds, MenuNeedRow, NeedCourse, MenuNeed } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';

import { api } from '../../../api.ts';

const POLL_MS = 8000;

/** The figures are read again every 8 seconds, and at once when the menu on screen changes. */
export function useMenuNeeds(eventId: string, menu: EventMenu): MenuNeeds | null {
  const [read, setRead] = useState<{ eventId: string; needs: MenuNeeds } | null>(null);
  const [tick, setTick] = useState(0);
  const asked = useRef(0);
  const shown = useRef(0);

  useEffect(() => {
    const turn = ++asked.current;
    api.menuNeeds(eventId).then(
      (needs) => {
        if (turn < shown.current) return;
        shown.current = turn;
        setRead({ eventId, needs });
      },
      () => undefined,
    );
  }, [eventId, menu, tick]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), POLL_MS);

    return () => window.clearInterval(timer);
  }, []);

  return read?.eventId === eventId ? read.needs : null;
}

export const needKey = (need: MenuNeed): string => `${need.kind}-${need.code}`;

export const hasNeeds = (needs: MenuNeeds): boolean => needs.rows.length > 0 || needs.other != null;

export const needWords = (t: TFunction, row: MenuNeedRow): string =>
  t('dietaryNeeds.need', {
    n: row.count,
    need: t(`dietaryNeeds.${row.need.kind}.${row.need.code}`),
  });

/** Biggest first; at equal counts allergies before diets, then alphabetically in the viewer's language. */
export function orderedNeeds(
  t: TFunction,
  language: string,
  rows: readonly MenuNeedRow[],
): MenuNeedRow[] {
  const collator = new Intl.Collator(language);
  const word = ({ need }: MenuNeedRow) => t(`dietaryNeeds.${need.kind}.${need.code}`);

  return [...rows].sort(
    (a, b) =>
      b.count - a.count ||
      (a.need.kind === b.need.kind ? 0 : a.need.kind === 'allergen' ? -1 : 1) ||
      collator.compare(word(a), word(b)),
  );
}

const warns = (course: NeedCourse): boolean => course.answer === 'choose' && course.suits === 0;

export function warningOf(
  t: TFunction,
  { need, count }: MenuNeedRow,
  course: NeedCourse,
): string | null {
  if (!warns(course)) return null;

  return need.kind === 'allergen'
    ? t('dietaryNeeds.allergyWarning', {
        count,
        course: course.name,
        allergen: t(`dietaryNeeds.cannotEat.${need.code}`),
      })
    : t('dietaryNeeds.dietWarning', {
        count,
        course: course.name,
        diet: t(`guestNeeds.dietAfterNothing.${need.code}`),
      });
}

export const warnedCourses = (needs: MenuNeeds): number =>
  new Set(needs.rows.flatMap((row) => row.courses.filter(warns).map((one) => one.course))).size;

export const warningsOn = (
  t: TFunction,
  language: string,
  needs: MenuNeeds,
  courseId: string,
): string[] =>
  orderedNeeds(t, language, needs.rows).flatMap((row) =>
    row.courses
      .filter((one) => one.course === courseId)
      .map((one) => warningOf(t, row, one))
      .filter((words) => words != null),
  );
