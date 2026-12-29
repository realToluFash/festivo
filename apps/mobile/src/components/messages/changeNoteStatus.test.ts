import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const conversation = readFileSync(new URL('./PersonConversation.tsx', import.meta.url), 'utf8');
const status = readFileSync(new URL('./NoticeStatus.tsx', import.meta.url), 'utf8');

describe('change note delivery status', () => {
  it('aligns each change delivery before the page seen line', () => {
    expect(conversation).toMatch(
      /item\.deliveries\.map\([\s\S]*?<NoticeStatus\b[^>]*alignWithFirstLine=\{item\.notice === 'change'\}[^>]*\/>\s*\)\)\}\s*<PageSeenLine at=\{item\.pageSeenAt\} clock=\{clock\} \/>/u,
    );
  });

  it('keeps the mark with the first line as the text wraps', () => {
    const row = status.match(/row: \{([^}]+)\}/u)?.[1];
    expect(row).toContain("flexDirection: 'row'");
    expect(row).toContain("alignItems: 'flex-start'");
    expect(row).not.toContain('flexWrap');
    expect(status).toContain('height: firstLine');
    expect(status).toContain('const height = lines[0]?.height');
    expect(status).toContain('setFirstLine(height)');
  });
});
