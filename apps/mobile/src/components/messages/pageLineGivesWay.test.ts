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
    expect(composer).toContain('onLayout={(event) => setNeeds(event.nativeEvent.layout.width)}');
  });

  it('otherwise takes its own line under the row, never dropped', () => {
    expect(composer).toContain('{tools && editing == null && !pageLineBeside && (');
    expect(composer).toContain('testID="messages.goesUnder"');
  });

  it('is measured by a one-line copy that screen readers skip on both platforms', () => {
    const copy = composer.slice(composer.indexOf('style={styles.measure}'));
    expect(copy).toMatch(/^[^>]*accessibilityElementsHidden/u);
    expect(copy).toMatch(/^[^>]*importantForAccessibility="no-hide-descendants"/u);
    expect(copy).toContain('<Text size={13} weight="medium" numberOfLines={1} accessible={false}>');
  });
});
