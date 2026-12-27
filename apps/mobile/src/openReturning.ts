import { openAuthSessionAsync } from 'expo-web-browser';

import { awaitReturn } from './providerReturn.ts';

export async function openReturning(url: string, returnTo: string) {
  const release = awaitReturn(returnTo);
  try {
    return await openAuthSessionAsync(url, returnTo);
  } finally {
    release();
  }
}
