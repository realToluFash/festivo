import { router } from 'expo-router';

/** Use a different number in sign-up: back to the number step only when it is what lies `under` the code, since signing in again puts the code over Welcome (sc-201615). */
export function backToNumber(under: string | undefined): void {
  if (under === 'number' && router.canGoBack()) router.back();
  else router.replace('/phone?from=onboarding&edits=1');
}
