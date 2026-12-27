import { ApiError } from '@soirely/api-client';
import type { NavigateFunction } from 'react-router';

import { dropRegistration } from './pendingRegistration.ts';

export function goToClosedSignup(navigate: NavigateFunction): void {
  dropRegistration();
  void navigate('/register', { replace: true, state: { signupClosed: true } });
}

export function isSignupClosed(error: unknown): boolean {
  return error instanceof ApiError && error.is('signup_closed');
}
