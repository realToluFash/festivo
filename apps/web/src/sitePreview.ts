import { ApiError } from '@soirely/api-client';

import { config } from './config.ts';
import { providerOnlyBy, ssoRequiredBy } from './session.ts';

/** The site is open for Paddle's review while sign-up and self-service reset are closed (sc-202137). */
export function inPreview(): boolean {
  return config().paddleReviewPreview === true;
}

/** Every refused sign-in reads the same in preview, so none says whether the account exists or is approved. */
export function isPreviewRefusal(error: unknown): boolean {
  if (!inPreview() || !(error instanceof ApiError)) return false;

  return (
    error.is('invalid_credentials') ||
    error.is('forbidden') ||
    error.is('too_many_attempts') ||
    ssoRequiredBy(error.problem) != null ||
    providerOnlyBy(error.problem) != null
  );
}
