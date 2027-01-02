import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');

describe('an iPad turned with a guest form open keeps what was typed (D190502-03)', () => {
  const forms = screen.slice(
    screen.indexOf('const forms = ('),
    screen.indexOf('const overlays = ('),
  );
  const framed = screen.slice(screen.indexOf('const overlays = ('));

  it.each([
    'EditGuest',
    'RecordReply',
    'AgreeWhatsApp',
    'MarkInvited',
    'ChoosePeople',
    'ReviewList',
  ])('lays %s beside the frame, which is a new one each way round', (form) => {
    expect(forms).toContain(`<${form}\n`);
    expect(framed).not.toContain(`<${form}\n`);
  });

  it('draws them after the frame in both of its layouts', () => {
    expect(screen.match(/<\/EventFrame>\s*\{forms\}\s*<\/>/gu)).toHaveLength(2);
  });
});
