import { ApiError } from '@soirely/api-client';
import { router } from 'expo-router';

import { api } from './api.ts';
import { dropRegistration } from './pendingRegistration.ts';

export async function openSignup(): Promise<void> {
  const open = await api.signupIsOpen().catch(() => true);
  router.push(open ? '/register' : '/sign-up-closed');
}

export function isSignupClosed(error: unknown): boolean {
  return error instanceof ApiError && error.is('signup_closed');
}

export async function replaceWithClosedSignup(fromCode = false): Promise<void> {
  await dropRegistration();
  if (fromCode && router.canDismiss()) router.dismissAll();
  router.replace('/sign-up-closed');
}
