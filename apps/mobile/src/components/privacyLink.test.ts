import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join('src', 'components', name), 'utf8');

describe('Privacy before the door code and the number are given (sc-206779)', () => {
  const redeem = read('Redeem.tsx');

  it('is docked under Continue and under Send code, and is on no other step', () => {
    expect(redeem).toMatch(/testID="redeem\.enter\.continue"\s*\/>\s*<PrivacyLink docked \/>/u);
    expect(redeem).toMatch(
      /testID="redeem\.event\.send"\s*\/>\s*\{!over && <PrivacyLink docked \/>\}/u,
    );
    expect(redeem.match(/<PrivacyLink\b/gu)).toHaveLength(3);
  });

  it('scrolls under the 18+ box at the accessibility sizes, Send code docked alone', () => {
    expect(redeem).toMatch(
      /\{!signedIn && over && \(\s*<View[^>]*>\s*\{confirm\}\s*<PrivacyLink \/>\s*<\/View>\s*\)\}/u,
    );
  });

  it('opens as Welcome’s Privacy does, given nothing of the step', () => {
    const links = read('LegalLinks.tsx');
    const own = links.slice(links.indexOf('export function PrivacyLink('));
    expect(own).toMatch(/PrivacyLink\(\{ docked = false \}: \{ docked\?: boolean \}\)/u);
    expect(own).toContain('<LegalLink doc="privacy" room={room} />');
    expect(own).toContain('legalAddress(config.webBaseUrl, doc, currentLocale())');
  });
});
