import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

function source(...path: string[]): string {
  return readFileSync(join(...path), 'utf8');
}

function pasteHandler(file: string): string {
  const at = file.indexOf('usePasteCode(');
  if (at < 0) throw new Error('No usePasteCode in the source.');

  return file.slice(at, file.indexOf('\n  });\n', at));
}

function element(file: string, name: string, from: number): string {
  const at = file.indexOf(`<${name}`, from);
  if (at < 0) throw new Error(`No <${name} in the source.`);

  return file.slice(at, file.indexOf('>\n', at));
}

const codeStep = source('src', 'steps', 'CodeStep.tsx');
const codeForm = source('src', 'components', 'CodeForm.tsx');
const verifyScreen = source('src', 'components', 'AccountVerify.tsx');
const lostTwoFactor = source('app', 'lost-two-factor.tsx');
const verifyPhone = source('app', 'verify-phone.tsx');
const redeemPhone = source('src', 'components', 'RedeemPhone.tsx');

describe('Paste code sends a found code only where the sixth box would (sc-99215)', () => {
  it('sends it from the code boxes, as the sixth typed digit does', () => {
    expect(pasteHandler(codeStep)).toContain('onCode(found)');
  });

  it('only fills the field on the screens with their own Verify button', () => {
    expect(pasteHandler(codeForm)).not.toMatch(/onVerify|onCode/u);
    expect(pasteHandler(verifyScreen)).not.toMatch(/onVerify|verify\(/u);
    expect(lostTwoFactor).toMatch(
      /function PastePhoneCode\(\{ typed, onCode \}[\s\S]*?\{\s+const paste = usePasteCode\(onCode\);/u,
    );
    const handed = lostTwoFactor.slice(
      lostTwoFactor.indexOf('<PastePhoneCode'),
      lostTwoFactor.indexOf('/>\n', lostTwoFactor.indexOf('<PastePhoneCode')),
    );
    expect(handed).toContain('onCode={(found) => {');
    expect(handed).not.toMatch(/submit|verify/iu);
  });

  it('offers it on the phone code boxes of onboarding and of a door code', () => {
    expect(element(verifyPhone, 'CodeStep', 0)).toContain('pastes');
    expect(element(redeemPhone, 'CodeStep', 0)).toContain('pastes');
  });

  it('clears a pasted code when a new one is sent, so Verify cannot spend a try on the old one', () => {
    const resend = codeForm.slice(
      codeForm.indexOf('function resend('),
      codeForm.indexOf('\n  }\n', codeForm.indexOf('function resend(')),
    );
    expect(resend).toContain('setPasted(null);');
    expect(codeForm.match(/onResend\(\);/gu)).toHaveLength(1);
    expect(verifyScreen).toMatch(/async function sendAgain[\s\S]*?setPasted\(null\);/u);
  });
});

describe('a found paste on Lost your two-factor leaves Paste above the keys (sc-99215)', () => {
  const handed = lostTwoFactor.slice(
    lostTwoFactor.indexOf('<PastePhoneCode'),
    lostTwoFactor.indexOf('/>\n', lostTwoFactor.indexOf('<PastePhoneCode')),
  );

  it('focuses the boxes from beside them, never through a check', () => {
    expect(handed).toContain('boxes.phoneCode.current?.focusBeside();');
    expect(handed).not.toContain('focusChecked');
  });

  it('leaves boxes holding the keys alone, so no check scroll brings the boxes without Paste', () => {
    const field = source('src', 'components', 'Field.tsx');
    const beside = field.slice(
      field.indexOf('export function focusBeside('),
      field.indexOf('\n}\n', field.indexOf('export function focusBeside(')),
    );
    expect(beside).toContain(
      'if (input == null || (input.isFocused() && Keyboard.isVisible())) return;',
    );
    expect(beside).not.toMatch(/focusChecked|fieldChecked/u);
  });

  it('raises the keys on boxes without them with no check, so the group lift places Paste and the sent line', () => {
    const field = source('src', 'components', 'Field.tsx');
    const beside = field.slice(
      field.indexOf('export function focusBeside('),
      field.indexOf('\n}\n', field.indexOf('export function focusBeside(')),
    );
    expect(beside).toContain('input.focus();');
  });
});

describe('a found paste keeps the focused group the keys dipped under (sc-99215)', () => {
  const stepScreen = source('src', 'steps', 'StepScreen.tsx');
  const keysEffect = stepScreen.slice(
    stepScreen.indexOf('  useEffect(() => {\n    if (!keysUp) {'),
    stepScreen.indexOf('}, [keysUp]);'),
  );

  it('forgets the group only once the keys have stayed down for a settle', () => {
    expect(keysEffect).toContain('const forget = setTimeout(');
    expect(keysEffect).toContain('SETTLED_MS');
    expect(keysEffect).toContain('return () => clearTimeout(forget);');
  });

  it('never forgets it the moment the keys go down', () => {
    expect(keysEffect).not.toMatch(/return \(\) => \{\s*setSizes/u);
  });
});

describe('a found paste brings back the scroll the keys dipped from (sc-99215)', () => {
  const stepScreen = source('src', 'steps', 'StepScreen.tsx');
  const dip = stepScreen.slice(
    stepScreen.indexOf('    let before: number | null = null;'),
    stepScreen.indexOf(
      '  }, [screenScroll]);',
      stepScreen.indexOf('    let before: number | null = null;'),
    ),
  );

  it('reads the offset as the keys start down, before the grown view can pull it back', () => {
    expect(dip).toContain(
      "'keyboardWillHide', () => {\n      before = screenScroll.offset.current;",
    );
  });

  it('forgets it once the keys have stayed down for a settle', () => {
    expect(dip).toMatch(/forget = setTimeout\(\(\) => \{\s+before = null;\s+\}, SETTLED_MS\);/u);
  });

  it('only takes the scroll back to it, never undoing a lift that has since gone further', () => {
    expect(dip).toContain('if (screenScroll.offset.current < was)');
    expect(dip).toContain('scrollTo({ y: was, animated: false })');
  });
});
