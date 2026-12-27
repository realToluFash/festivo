import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

describe.each(['.env.example', 'deploy/env.example', 'deploy/backup.env.example'])('%s', (file) => {
  it('leaves no empty key with an inline comment, which compose reads as the value', () => {
    const lines = readFileSync(file, 'utf8').split('\n');

    expect(lines.filter((line) => /^[A-Z0-9_]+=\s+#/.test(line))).toEqual([]);
  });
});
