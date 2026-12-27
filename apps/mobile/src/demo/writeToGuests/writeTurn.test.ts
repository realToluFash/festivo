import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const FOLDER = join('src', 'demo', 'writeToGuests');
const read = (file: string) => readFileSync(join(FOLDER, file), 'utf8');

describe('an iPad turned while a message is written keeps what is open and typed', () => {
  const screen = read('WriteScreen.tsx');
  const drawn = readdirSync(FOLDER).filter((file) => file.endsWith('.tsx'));

  it('lays every sheet over the frame, whose sides change when the iPad is turned', () => {
    const framed = screen.indexOf('</WriteFrame>');
    const sheets = ['ToPicker', 'InsertMenu', 'PreviewAs', 'CheckSheet', 'WhenSheet'];

    expect(framed).toBeGreaterThan(0);
    for (const sheet of sheets) expect(screen.indexOf(`<${sheet}`), sheet).toBeGreaterThan(framed);
  });

  it.each(drawn)('%s draws one tree for both ways up', (file) => {
    expect(read(file)).not.toMatch(
      /(?:\bacross|\bupright|\blandscape|\bportrait|layout [!=]== '(?:landscape|portrait)') (?:\?\s*\(?|&&\s*\(?)\s*</u,
    );
  });

  it('keeps the view around the page a native one, so the field in use stays in the window', () => {
    const frame = readFileSync(join('src', 'demo', 'settings', 'Frame.tsx'), 'utf8');

    expect(frame).toMatch(/collapsable=\{false\}\s+style=\{\[styles\.main, !upright/u);
  });

  it('writes the box in one place, in a sheet on a phone and in the pane on an iPad', () => {
    expect(screen.match(/<Composer\b/gu)).toHaveLength(1);
  });
});
