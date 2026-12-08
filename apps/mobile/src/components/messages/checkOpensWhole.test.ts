import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const page = messages.slice(
  messages.indexOf('function NewPage('),
  messages.indexOf('const styles ='),
);

describe('Send pressed with the keys up on a phone (sc-32077, on qa3’s #117438)', () => {
  it('opens the check at its top, as the demo holds it, rather than scrolled past its sentence', () => {
    expect(page).toContain('view.current.checkAt = event.nativeEvent.layout.y;');
    expect(page).toContain('y: Math.min(checkAt, Math.max(content - height, 0))');
  });

  it('still keeps the end of the conversation in view when no check is open', () => {
    expect(page).toContain('if (!heldAtTop || checkAt == null || height === 0)');
    expect(page).not.toContain(
      'onContentSizeChange={() => stream.current?.scrollToEnd({ animated: false })}',
    );
  });
});

describe('A tall check on the tablet (sc-126757, qa5’s #135036)', () => {
  it('opens at its foot, Send whole over the composer, as the pane demo does', () => {
    expect(page).toContain('const heldAtTop = phone && checking;');
  });
});

describe('The check with the keys up on a phone (sc-137714, ux’s #137461)', () => {
  it('counts the keys as well as the composer in the room under its last row', () => {
    expect(page).toContain('hiddenAtFoot({ y, height }, [composerTop, keysTop.current])');
    expect(page).toContain('underFoot > 0 && { paddingBottom: tokens.spaceLg + underFoot }');
    expect(page).toContain('<View ref={composer} collapsable={false} onLayout={measureFoot}>');
  });

  it('stays where it was dragged as the keys go down, rather than going back to its top', () => {
    expect(page).toContain('if (heldAtTop && dragged.current) return;');
    expect(page).toContain('dragged.current = true;');
  });
});
