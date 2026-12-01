import type { TFunction } from 'i18next';

export type RefusedAt = 'start' | 'fire' | 'next' | 'end' | 'threshold';

const REFUSAL_TITLE: Record<RefusedAt, string> = {
  start: 'service.run.refusalStart',
  fire: 'service.run.refusalFire',
  next: 'service.run.refusalNext',
  end: 'service.run.refusalEnd',
  threshold: 'service.run.refusalThreshold',
};

export function serviceRefusalTitle(
  t: TFunction,
  language: string,
  at: RefusedAt,
  course: string,
): string {
  return t(REFUSAL_TITLE[at], { course: course.toLocaleLowerCase(language) });
}
