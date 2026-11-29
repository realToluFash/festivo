import { ApiError } from './problem.ts';

/** The server's own words for a refusal, its first violation before its detail; null when nothing answered or it said nothing. */
export function refusalLine(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status === 0) return null;

  return error.problem.violations?.[0]?.message ?? error.problem.detail ?? null;
}
