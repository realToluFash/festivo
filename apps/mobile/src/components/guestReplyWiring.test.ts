import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const guests = read('EventGuests.tsx');
const details = read('GuestDetails.tsx');
const invitation = read('GuestInvitation.tsx');

describe('Guest reply actions while the event is paused (sc-203067)', () => {
  it('uses the event’s current invitation offer for Record a reply on the card and under Reply', () => {
    expect(guests).toContain('invitation={invitationOfferOf(phase, manages, t)}');
    expect(details).toContain('const records = after.records && invitation?.records === true;');
    expect(details).toMatch(
      /records && \(shown === 'noReply' \|\| guest\.repliesReopened != null\)[\s?{]*label: t\('guestList\.recordReply'\)/,
    );
    expect(details).toMatch(
      /\{records && \(\s*<TextAction\s+ref=\{recordRef\}\s+label=\{t\('guestList\.recordReply'\)\}/,
    );
  });

  it('shows the copy-and-mark instruction on the card and Invitation row only when invitations are offered', () => {
    expect(details).toMatch(
      /shown === 'notYetInvited'\s*\? invitation\?\.invites\s*\? t\('guestList\.copyFirst'\)\s*:\s*null/,
    );
    expect(invitation).toMatch(
      /title=\{t\(REPLY_KEY\.notYetInvited\)\}\s+line=\{offer\.invites \? t\('guestList\.copyFirst'\) : undefined\}/,
    );
  });
});
