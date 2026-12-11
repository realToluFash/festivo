import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const composer = readFileSync(join('src', 'components', 'messages', 'Composer.tsx'), 'utf8');

describe('The composer’s page line beside Send (sc-32077, on ux’s #117555)', () => {
  it('stays beside Send only while its one-line width fits the room there', () => {
    expect(composer).toContain(
      'const pageLineBeside = room == null || needs == null || needs <= room;',
    );
    expect(composer).toContain('onLayout={(event) => setRoom(event.nativeEvent.layout.width)}');
    expect(composer).toContain('onWidth={(_, width) => setNeeds(width)}');
  });

  it('otherwise takes its own line under the row, never dropped', () => {
    expect(composer).toContain('{tools && editing == null && !pageLineBeside && (');
    expect(composer).toContain('testID="messages.goesUnder"');
  });

  it('is measured by the app’s hidden one-line measurer, which screen readers skip', () => {
    expect(composer).toContain(
      '<MeasuredWords\n          words={[t(\'eventMessages.goesOnTheirPage\')]}\n          size={13}\n          weight="medium"',
    );
    expect(composer).not.toContain('styles.measure');
  });
});
