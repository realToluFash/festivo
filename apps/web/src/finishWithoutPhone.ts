import { api } from './api.ts';
import { refreshAccount } from './session.ts';

/** Saving the details with no number removes the phone, so the gate rests on the email again. */
export async function finishWithoutPhone(name: string): Promise<void> {
  await api.completeProfile({ name });
  await refreshAccount();
}
