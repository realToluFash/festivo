import type { EventMenu, MenuNeeds, MenuNeedRow, NeedCourse, MenuNeed } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../../../api.ts';
import { useShownLanguage } from '../../../i18n/index.ts';

const POLL_MS = 8000;

interface NeedsRead {
  needs: MenuNeeds | null;
  failed: boolean;
  staleAt: string | null;
  retrying: boolean;
  onRetry: () => void;
}

/** The figures are read again every 8 seconds, and at once when the menu on screen changes. */
export function useMenuNeeds(eventId: string, menu: EventMenu): NeedsRead {
  const language = useShownLanguage();
  const [read, setRead] = useState<{
    eventId: string;
    turn: number;
    needs: MenuNeeds;
    at: Date;
  } | null>(null);
  const [failure, setFailure] = useState<{ eventId: string; turn: number } | null>(null);
  const [retry, setRetry] = useState(0);
  const asked = useRef(0);

  const ask = useCallback(() => {
    const turn = ++asked.current;
    api.menuNeeds(eventId).then(
      (needs) =>
        setRead((was) =>
          was != null && turn < was.turn ? was : { eventId, turn, needs, at: new Date() },
        ),
      () => setFailure((was) => (was != null && turn < was.turn ? was : { eventId, turn })),
    );

    return turn;
  }, [eventId]);

  useEffect(() => {
    ask();
  }, [ask, menu]);

  useEffect(() => {
    const timer = window.setInterval(ask, POLL_MS);

    return () => window.clearInterval(timer);
  }, [ask]);

  const shown = read?.eventId === eventId ? read : null;
  const failedTurn = failure?.eventId === eventId ? failure.turn : 0;
  const failed = failedTurn > (shown?.turn ?? 0);

  return {
    needs: shown?.needs ?? null,
    failed,
    staleAt: failed && shown != null ? readTime(shown.at, language) : null,
    retrying: retry > Math.max(shown?.turn ?? 0, failedTurn),
    onRetry: () => setRetry(ask()),
  };
}

/** On the viewer's own clock: the read happened on their device, not at the event. */
const readTime = (at: Date, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);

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
