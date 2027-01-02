import type { CoverSize, EventDraft, HostRow, VenueDraft } from '@soirely/domain';

import type { LeadChoice } from './FromEnquiry.tsx';

export interface NewEventTyped {
  draft: EventDraft;
  endChosen: boolean;
  venue: VenueDraft;
  timeZone: string;
  currency: string;
  hosts: HostRow[];
  lead: LeadChoice | null;
}

export interface NewEventPhoto {
  file: File;
  /** Null for one this browser cannot show: leaving deletes the upload it was shown from, so it is sent again. */
  size: CoverSize | null;
  position: number;
  description: string;
  guestsCanOpen: boolean;
}

export interface NewEventKept {
  typed: NewEventTyped;
  photo: NewEventPhoto | null;
}

const KEY = 'soirely.newEvent';

let held: (NewEventKept & { of: string }) | null = null;

/** One form, as `of` names it: the person, the organisation and the enquiry it was opened from. */
export function newEventOf(userId: string, organisationId: string, enquiryId: string | null) {
  return [userId, organisationId, enquiryId ?? ''].join(':');
}

/** New event as it was when a recovery link was followed (sc-222725). A file cannot go into session storage, so a reload loses the photo and keeps the rest. */
export function keepNewEvent(of: string, kept: NewEventKept): void {
  held = { ...kept, of };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ of, typed: kept.typed }));
  } catch {
    // Storage refused: the form comes back until a reload.
  }
}

export function readNewEvent(of: string): NewEventKept | null {
  if (held != null) return held.of === of ? { typed: held.typed, photo: held.photo } : null;

  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null');
    const stored = raw as { of?: unknown; typed?: Partial<NewEventTyped> } | null;
    const typed = stored?.typed;

    return stored?.of === of &&
      typed?.draft != null &&
      typed.venue != null &&
      Array.isArray(typed.hosts)
      ? { typed: typed as NewEventTyped, photo: null }
      : null;
  } catch {
    return null;
  }
}

export function forgetNewEvent(): void {
  held = null;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage refused: nothing was kept there.
  }
}
