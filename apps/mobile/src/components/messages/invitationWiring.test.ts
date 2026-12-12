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
const loads = invitation.slice(
  invitation.indexOf('export function useInvitationWords'),
  invitation.indexOf('export function InvitationCard'),
);

describe('the Invitation conversation in the app (sc-152467)', () => {
  it('draws an invitation as Soirely’s card, never as the hosts’ bubble', () => {
    expect(messages).toMatch(
      /open\.kind === 'message' && shown\.kind === 'invitation' \? \(\s*<>\s*<InvitationSaid/,
    );
  });

  it('fills the card in for the same guest as the web, with the invitation’s own words', () => {
    expect(invitation).toContain('useInvitationWords(eventId, invitationGuest(message))');
    expect(loads).toContain("api.guestMessagePreview(eventId, guestId, 'invitation')");
  });

  it('settles on Invitation alone with nobody to fill it in for, or when the words fail', () => {
    expect(loads).toContain("if (guestId == null) return { kind: 'plain' };");
    expect(loads).toMatch(
      /\(\) => current && setGot\(\{ id: guestId, words: \{ kind: 'plain' \} \}\)/,
    );
    expect(card).toContain("t('eventMessages.invite.title')");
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
