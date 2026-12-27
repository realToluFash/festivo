import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const here = join('src', 'components', 'messages');
const invitation = readFileSync(join(here, 'Invitation.tsx'), 'utf8');
const messages = readFileSync(join(here, 'EventMessages.tsx'), 'utf8');
const card = invitation.slice(
  invitation.indexOf('export function InvitationCard'),
  invitation.indexOf('export function InvitationSaid'),
);

describe('the Invitation conversation in the app (sc-152467)', () => {
  it('draws an invitation as Soirely’s card, never as the hosts’ bubble', () => {
    expect(messages).toMatch(
      /open\.kind === 'message' && shown\.kind === 'invitation' \? \(\s*<>\s*<InvitationSaid/,
    );
  });

  it('fills the card in for the same guest as the web, with the invitation’s own words', () => {
    expect(invitation).toContain('const guestId = invitationGuest(message)');
    expect(invitation).toContain('useInvitationWords(eventId, guestId, offline)');
  });

  it('uses the same offline state for the invitation preview and the banner', () => {
    expect(messages).toMatch(/<InvitationSaid\b[^>]*offline=\{offline != null\}/);
    expect(messages).toContain('<OfflineBand stale={offline}');
  });

  it('draws the plain card with the Invitation title alone', () => {
    const plain = card.slice(card.indexOf("words.kind === 'plain'"), card.indexOf('{words.title}'));
    expect(plain).toContain("t('eventMessages.invite.title')");
    expect(plain).not.toContain('words.lines');
  });

  it('is busy while it loads, its bars hidden from a screen reader', () => {
    expect(card).toContain('accessibilityState={loading ? { busy: true } : undefined}');
    expect(card).toMatch(
      /accessibilityElementsHidden\s+importantForAccessibility="no-hide-descendants"/,
    );
  });

  it('is not a button', () => {
    expect(card).not.toMatch(/Pressable|onPress|accessibilityRole/);
  });

  it('heads the hosts’ note with A note from {hosts}, and says Soirely’s own words under the card', () => {
    expect(invitation).toContain("t('eventMessages.invite.noteFrom'");
    expect(card).toContain("t('eventMessages.invite.soirelysOwn')");
  });
});
