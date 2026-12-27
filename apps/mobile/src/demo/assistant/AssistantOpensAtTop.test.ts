import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const parts = readFileSync(join('src', 'demo', 'assistant', 'AssistantParts.tsx'), 'utf8');
const panel = readFileSync(join('src', 'demo', 'assistant', 'AssistantFrame.tsx'), 'utf8');

describe('At large text Assistant opens on its title, Knows line and × (sc-200194, QA #200187)', () => {
  it('skips the scroll to the latest turn on opening once the header scrolls with the talk', () => {
    expect(parts).toMatch(
      /const opening = useRef\(true\);\s*const toEnd = useEffectEvent\(\(\) => \{\s*if \(opening\.current\) \{\s*opening\.current = false;\s*if \(large\) return;\s*\}/u,
    );
  });

  it('opens afresh each time, since the closed panel unmounts its conversation view', () => {
    expect(panel).toMatch(/if \(!open\) return null;[\s\S]*?<AssistantBody/u);
  });

  it('keeps the header inside the scroll from 135%, so the opening rule is what shows it', () => {
    expect(parts).toMatch(/\{large && head\}/u);
  });
});
