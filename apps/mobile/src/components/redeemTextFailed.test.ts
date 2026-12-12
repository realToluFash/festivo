import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const codeStep = readFileSync(join('src', 'steps', 'CodeStep.tsx'), 'utf8');
const redeemPhone = readFileSync(join('src', 'components', 'RedeemPhone.tsx'), 'utf8');

function textInstead(): string {
  const at = redeemPhone.indexOf('async function textInstead(');

  return redeemPhone.slice(at, redeemPhone.indexOf('\n  }\n', at));
}

describe('a failed Text it to me instead on the staff link’s code step (sc-146027)', () => {
  it('says the text could not be sent, not that something went wrong', () => {
    const tap = textInstead();
    const caught = tap.slice(tap.indexOf('} catch'));
    expect(caught).toContain('setTextFailed(true)');
    expect(caught).not.toContain("kind: 'failed'");
    expect(redeemPhone).toContain(
      "note={textFailed && !texted ? t('verifyPhone.textInsteadFailed') : null}",
    );
  });

  it('keeps the note until the next tap, through a Send a new code', () => {
    expect(textInstead()).toMatch(
      /^async function textInstead\(\): Promise<void> \{\s+keysStayDown\(\);\s+setTextFailed\(false\);/,
    );
    const resend = redeemPhone.slice(
      redeemPhone.indexOf('async function sendNew('),
      redeemPhone.indexOf('async function textInstead('),
    );
    expect(resend).not.toContain('setTextFailed');
    expect(resend).toContain("setStatus({ kind: 'failed' })");
  });

  it('reads the note out under the quiet buttons', () => {
    const ways = codeStep.slice(codeStep.indexOf('<View style={[styles.ways'));
    expect(ways.indexOf('<Says words={note} />')).toBeGreaterThan(
      ways.indexOf('testID={`${testID}.resend`}'),
    );
  });
});
