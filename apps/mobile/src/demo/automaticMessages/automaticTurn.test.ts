import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const FOLDER = join('src', 'demo', 'automaticMessages');
const read = (file: string) => readFileSync(join(FOLDER, file), 'utf8');
const SCREENS = ['AutomaticScreen.tsx', join('..', 'writeToGuests', 'WriteScreen.tsx')];

describe('an iPad turned keeps what is open, and the place in the page', () => {
  const drawn = readdirSync(FOLDER).filter((file) => file.endsWith('.tsx'));

  it.each(SCREENS)(
    '%s lays every layer over the frame, whose sides change when the iPad is turned',
    (file) => {
      const screen = read(file);
      const framed = screen.indexOf('</WriteFrame>');

      expect(framed).toBeGreaterThan(0);
      expect(screen.indexOf('<AutomaticLayers')).toBeGreaterThan(framed);
      for (const layer of ['DeliveryRules', 'PreviewSheet', 'ChannelsSheet', 'OffDialog'])
        expect(read('AutomaticPane.tsx'), layer).toContain(`<${layer}`);
    },
  );

  it.each(drawn)('%s draws one tree for both ways up', (file) => {
    expect(read(file)).not.toMatch(
      /(?:\blandscape|\bportrait|layout [!=]== '(?:landscape|portrait)') (?:\?\s*\(?|&&\s*\(?)\s*</u,
    );
  });

  it('gives a sheet the height of its words in an upright dialog, which has none of its own', () => {
    expect(read('AutomaticSheet.tsx')).toContain("hugs={!tall || layout === 'portrait'}");
  });

  it.each(SCREENS)(
    '%s draws the timeline once, over the list on a phone and beside it on an iPad',
    (file) => {
      expect(read(file).match(/<AutomaticPane\b/gu)).toHaveLength(1);
    },
  );
});
