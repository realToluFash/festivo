import { ApiError } from '@soirely/api-client';
import { router } from 'expo-router';

import { api } from './api.ts';
import { dropRegistration } from './pendingRegistration.ts';
import { within } from './within.ts';

const ANSWER_MS = 1500;

let opening: Promise<void> | null = null;

export function openSignup(): Promise<void> {
  opening ??= openWhichever().finally(() => {
    opening = null;
  });

  return opening;
}

async function openWhichever(): Promise<void> {
  const open = await within(
    api.signupIsOpen().catch(() => true),
    ANSWER_MS,
    true,
  );
  router.push(open ? '/register' : '/sign-up-closed');
}

export function isSignupClosed(error: unknown): boolean {
  return error instanceof ApiError && error.is('signup_closed');
}

export async function replaceWithClosedSignup(fromCode = false): Promise<void> {
  await dropRegistration();
  if (!fromCode) {
    router.replace('/sign-up-closed');
    return;
  }

  if (router.canDismiss()) router.dismissAll();
  router.replace('/welcome');
  router.push('/sign-up-closed');
}
