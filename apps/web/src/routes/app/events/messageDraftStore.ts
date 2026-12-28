import { useSyncExternalStore } from 'react';
import type { Composed } from '@soirely/api-client';

/** What Messages lends the assistant's draft card (sc-3994): New message's words while it is open, and the way to fill it. */
export interface ComposerLink {
  held: Composed | null;
  open: (filled: Composed) => void;
  replace: (filled: Composed) => void;
  undo: () => void;
  keep: () => boolean;
}

export interface MessageDraftShared {
  composer: ComposerLink | null;
  /** A draft used from Overview, which Messages opens in New message when it arrives. */
  waiting: Composed | null;
}

const NONE: MessageDraftShared = { composer: null, waiting: null };
const shared = new Map<string, MessageDraftShared>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function change(eventId: string, next: Partial<MessageDraftShared>): void {
  const now = shared.get(eventId) ?? NONE;
  if (Object.entries(next).every(([key, value]) => now[key as keyof MessageDraftShared] === value))
    return;
  shared.set(eventId, { ...now, ...next });
  for (const listener of listeners) listener();
}

export function shareComposer(eventId: string, composer: ComposerLink | null): void {
  change(eventId, { composer });
}

export function waitInMessages(eventId: string, waiting: Composed): void {
  change(eventId, { waiting });
}

export function takeWaiting(eventId: string): Composed | null {
  const waiting = sharedDraftNow(eventId).waiting;
  if (waiting != null) change(eventId, { waiting: null });

  return waiting;
}

export function sharedDraftNow(eventId: string): MessageDraftShared {
  return shared.get(eventId) ?? NONE;
}

export function useMessageDraftShared(eventId: string | null | undefined): MessageDraftShared {
  return useSyncExternalStore(
    subscribe,
    () => (eventId == null ? NONE : sharedDraftNow(eventId)),
    () => NONE,
  );
}
