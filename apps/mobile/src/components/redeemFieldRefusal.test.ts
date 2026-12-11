import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const redeem = readFileSync(join('src', 'components', 'Redeem.tsx'), 'utf8');

function send(): string {
  const at = redeem.indexOf('async function send(');

  return redeem.slice(at, redeem.indexOf('\n  }\n', at));
}

describe('a field refusal on the door code’s event step after an offline failure (sc-148733)', () => {
  it('removes the line above Your name when the server refuses a field', () => {
    const caught = send().slice(send().indexOf('} catch'));
    const fields = caught.slice(caught.indexOf('setJoining(false);'));
    expect(fields).toContain('setTrouble(null);');
    expect(fields.indexOf('setTrouble(null);')).toBeLessThan(fields.indexOf('setNameSaid('));
  });

  it('keeps the line when the phone’s own check sends nothing', () => {
    const checks = send().slice(0, send().indexOf('setJoining(true);'));
    expect(checks).not.toContain('setTrouble');
  });

  it('still shows the line again after another failure that is not a field refusal', () => {
    const caught = send().slice(send().indexOf('} catch'));
    expect(caught).toMatch(
      /if \(said\.name == null && said\.number == null\) \{\s+refused\(error\);/,
    );
  });
});
