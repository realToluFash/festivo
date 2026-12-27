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
    expect(page).toContain('y: scrollTopAt({ top: checkAt, content, height })');
  });

  it('still keeps the end of the conversation in view when no check is open', () => {
    expect(page).toContain('const to = settleTo({');
    expect(page).not.toContain(
      'onContentSizeChange={() => stream.current?.scrollToEnd({ animated: false })}',
    );
  });
});

describe('New message on the tablet (sc-184034)', () => {
  it('uses the check position in the tablet stream as well as on the phone', () => {
    expect(page).toContain('heldAtTop: checking,');
    expect(page).toContain("holdAfter(hold.current, { kind: 'drag', kept: checking })");
  });
});
