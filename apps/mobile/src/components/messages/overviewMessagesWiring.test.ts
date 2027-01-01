import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

const screen = readFileSync(new URL('../EventScreen.tsx', import.meta.url), 'utf8');

it('shows Overview message counts and status only with the permission to reply and match', () => {
  expect(screen).toMatch(
    /const managesMessages = event\?\.permissions\.includes\('messages\.manage'\) === true;/,
  );
  const overview = screen.match(/<EventPage\b[\s\S]*?^\s*\/>/m)?.[0];
  const messageCounts = overview?.match(/\bmessageCounts=\{([^}]+)\}/)?.[1];

  expect(messageCounts).toBe('managesMessages ? conversationCounts : null');
});

it('passes Overview navigation to the hook so returning to the tab reads counts again', () => {
  expect(screen).toMatch(/useConversationCounts\(\{[^}]*overview: area === 'overview'/);
});
