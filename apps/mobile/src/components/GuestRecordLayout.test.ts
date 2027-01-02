import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const product = read('./GuestRecord.tsx');
const demo = read('../demo/guests/GuestEdit.tsx');

describe('Record a reply on a tablet (sc-164526)', () => {
  it('opts into docking in the product and the demo', () => {
    const recordScreen = /<FocusedScreen\b[^>]*\bdocked\b[^>]*testID="guest\.record"/u;

    expect(product).toMatch(recordScreen);
    expect(demo).toMatch(recordScreen);
  });
});

describe('Record a reply heading (sc-203100)', () => {
  it('opens the form with the full invitation holder name before notices and choices', () => {
    expect(product).toMatch(
      /testID="guest\.record"\s*>\s*<GuestRecordHeading\s+name=\{guest\.fullName\}\s+holderLabel=\{guest\.companions\.length > 0 \? t\('guestList\.invitationHolder'\) : undefined\}/u,
    );
    expect(demo).toMatch(/testID="guest\.record"\s*>\s*<GuestRecordHeading\s+name=\{g\.name\}/u);
  });
});

describe('Record a reply, offline (sc-203100)', () => {
  it('sets the line under the refusal as the demo does', () => {
    const offline = (line: string) =>
      new RegExp(
        String.raw`testID="guest\.record\.offline">\s*<AlertLine text=\{[^}]+\} />\s*<AmberLine text=\{${line}\} />`,
        'u',
      );

    expect(product).toMatch(offline(String.raw`t\('guestList\.offlineRefusedLine'\)`));
    expect(demo).toMatch(offline(String.raw`W\.offlineLine`));
  });

  it('reads both lines out as the demo does', () => {
    expect(product).toContain('if (error instanceof ApiUnreachableError) refuseOffline();');
    expect(product).toMatch(
      /setRefusal\('offline'\);\s*readOut\(`\$\{t\('guestList\.offlineRefused'\)\} \$\{t\('guestList\.offlineRefusedLine'\)\}`, \{\s*interrupts: true,?\s*\}\);/u,
    );
    expect(demo).toContain('readOut(`${W.offline} ${W.offlineLine}`, { interrupts: true });');
  });
});
