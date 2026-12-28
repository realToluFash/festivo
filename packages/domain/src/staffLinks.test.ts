import type { StaffEntry } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { staffLinkTextSummary } from './staffLinks.ts';

const entry = (over: Partial<StaffEntry> = {}): StaffEntry => ({
  id: 'st_1',
  fullName: 'Amina Yusuf',
  mobile: '+2348031110004',
  email: null,
  job: null,
  station: null,
  stations: [],
  stationRemoved: null,
  leads: false,
  floorLead: false,
  shifts: [],
  link: 'none',
  linkBy: null,
  linkAt: null,
  linkVia: null,
  linkText: null,
  linkTextNotDeliveredAt: null,
  linkTextNotDeliveredReason: null,
  textsStopped: false,
  briefing: 'none',
  briefingCopy: null,
  contactsErased: false,
  notice: null,
  inApp: false,
  noticeReach: 'none',
  ...over,
});

describe('staff link text summary for roster entries', () => {
  const waiting = { state: 'waits', until: '09:00' } as const;

  it('shows pending when a first Briefing text with a copied link is waiting', () => {
    expect(staffLinkTextSummary([entry({ link: 'copied', linkText: waiting })])).toBe('pending');
  });

  it('keeps the sent summary while a Briefing resend is waiting', () => {
    const resend = entry({ link: 'sent', briefing: 'changed', linkText: waiting });
    expect(staffLinkTextSummary([resend])).toBe('allSent');
  });

  it('keeps an outstanding text pending even when the recipient has stopped texts', () => {
    const stopped = entry({ link: 'shared', textsStopped: true, linkText: waiting });
    expect(staffLinkTextSummary([stopped])).toBe('pending');
  });

  it('shows neither when a stopped recipient still has a link owed alongside a sent link', () => {
    const stopped = entry({ link: 'shared', textsStopped: true });
    const sent = entry({ id: 'st_2', mobile: '+2348031110005', link: 'sent' });
    expect(staffLinkTextSummary([stopped, sent])).toBeNull();
  });

  it('shows neither when nobody has a mobile number', () => {
    expect(staffLinkTextSummary([entry({ mobile: null, link: 'no_mobile' })])).toBeNull();
  });
});
