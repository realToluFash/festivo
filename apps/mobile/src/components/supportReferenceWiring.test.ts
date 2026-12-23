import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const claim = read('./MembersClaim.tsx');
const lost = read('../../app/lost-two-factor.tsx');
const members = read('../../app/settings/members.tsx');

describe('a refusal that sends you to Soirely support shows its reference (sc-138902)', () => {
  it('on the owner claim, keeps the reference only for owner_claim_managed and shows it', () => {
    expect(claim).toMatch(
      /reference:\s*error instanceof ApiError && error\.is\('owner_claim_managed'\) \? error\.reference : null,/u,
    );
    expect(members).toMatch(/<ClaimRefused[^>]*reference=\{owner\.refusal\.reference\}/u);
    expect(claim).toMatch(
      /<SupportReference reference=\{reference\} testID="ownerClaim\.reference"/u,
    );
  });

  it('on a lost second factor, carries the refusal reference to Nobody from both paths', () => {
    expect(lost).toMatch(
      /kind: 'nobody',\s*supportAddress: opening\.supportAddress,\s*reference: refusal instanceof ApiError \? refusal\.reference : null,/u,
    );
    expect(lost).toMatch(/onNobody\(refusal instanceof ApiError \? refusal\.reference : null\);/u);
    expect(lost).toMatch(
      /onNobody=\{\(reference\) => \{[\s\S]*?setView\(\{ kind: 'nobody', supportAddress: view\.state\.supportAddress, reference \}\);/u,
    );
    expect(lost).toMatch(
      /<Nobody supportAddress=\{view\.supportAddress\} reference=\{view\.reference\} \/>/u,
    );
    const nobody = /function Nobody\([\s\S]*?\n\}\n/u.exec(lost)?.[0] ?? '';
    expect(nobody).toMatch(/reference=\{reference\}/u);
  });
});
