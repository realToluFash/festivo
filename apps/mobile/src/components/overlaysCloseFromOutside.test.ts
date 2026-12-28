import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');
const overlays = readdirSync(here, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx'))
  .filter((file) => /<Modal\b/.test(read(file)));

describe('a push or link clears every overlay the app draws, not only Sheet (sc-102662)', () => {
  it('finds the overlays', () => {
    expect(overlays).toEqual(expect.arrayContaining(['CalendarOverlays.tsx', 'Sheet.tsx']));
  });

  it.each(overlays)('%s notes itself open', (file) => {
    expect(read(file)).toMatch(/useOpenSheet\(/);
  });

  it("the tablet's centred dialog is held while its request runs, as the phone's sheet is", () => {
    const subscribe = read('CalendarSubscribe.tsx');
    expect(subscribe.match(/held=\{resetting\}/g)).toHaveLength(2);
  });
});
