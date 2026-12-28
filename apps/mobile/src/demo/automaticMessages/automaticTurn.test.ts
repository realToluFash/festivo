import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const FOLDER = join('src', 'demo', 'automaticMessages');
const read = (file: string) => readFileSync(join(FOLDER, file), 'utf8');

describe('an iPad turned keeps what is open, and the place in the page', () => {
  const screen = read('AutomaticScreen.tsx');
  const drawn = readdirSync(FOLDER).filter((file) => file.endsWith('.tsx'));

  it('lays every layer over the frame, whose sides change when the iPad is turned', () => {
    const framed = screen.indexOf('</WriteFrame>');
    const layers = ['DeliveryRules', 'PreviewSheet', 'ChannelsSheet', 'OffDialog'];

    expect(framed).toBeGreaterThan(0);
    for (const layer of layers) expect(screen.indexOf(`<${layer}`), layer).toBeGreaterThan(framed);
  });

  it.each(drawn)('%s draws one tree for both ways up', (file) => {
    expect(read(file)).not.toMatch(
      /(?:\blandscape|\bportrait|layout [!=]== '(?:landscape|portrait)') (?:\?\s*\(?|&&\s*\(?)\s*</u,
    );
  });

  it('gives a sheet the height of its words in an upright dialog, which has none of its own', () => {
    expect(read('AutomaticSheet.tsx')).toContain("hugs={!tall || layout === 'portrait'}");
  });

  it('draws the timeline once, over the list on a phone and beside it on an iPad', () => {
    expect(screen.match(/<Timeline\b/gu)).toHaveLength(1);
  });
});
