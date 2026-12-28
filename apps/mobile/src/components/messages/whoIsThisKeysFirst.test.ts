import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const sheet = read('Sheet.tsx');
const conversation = read(join('messages', 'PersonConversation.tsx'));
const picker = conversation.slice(
  conversation.indexOf('function MatchGuest('),
  conversation.indexOf('const styles = StyleSheet.create('),
);

describe('Who is this? keeps its sheet when the keys go first (sc-194920)', () => {
  it('has a scrim tap with the keys up on Android put away only the keys', () => {
    expect(sheet).toContain(
      "if (scrimKeysFirst && Platform.OS === 'android' && keysUp) putKeysAway();",
    );
    expect(sheet).toContain('onPress={scrimTap}');
  });

  it('asks its sheet for the keys-first scrim, and Back stays with EscapeAsBack', () => {
    expect(picker).toContain('scrimKeysFirst');
    expect(picker).not.toContain('Keyboard.');
  });

  it('keeps the guest chosen before a search that hides them', () => {
    expect(picker).toContain('const selected = guests.find((guest) => guest.id === picked);');
  });

  it('shows the Choose guests panel’s No guests match when the search finds nobody', () => {
    expect(picker).toContain("{found.length === 0 && query.trim() !== '' && (");
    expect(picker).toContain(
      `<NoGuestsMatch onClear={() => setQuery('')} testID="messages.match.clear" />`,
    );
    expect(read(join('messages', 'ToPanels.tsx'))).toContain(
      `<NoGuestsMatch onClear={() => onTyped('')} testID="messages.choose.clear" />`,
    );
  });
});
