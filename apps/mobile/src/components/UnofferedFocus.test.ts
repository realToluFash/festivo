import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const eventScreen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const appFrame = readFileSync(join('src', 'components', 'AppFrame.tsx'), 'utf8');
const bell = readFileSync(join('src', 'components', 'BellButton.tsx'), 'utf8');
const scan = readFileSync(join('app', 'events', '[id]', 'scan.tsx'), 'utf8');
const scannerTop = readFileSync(join('src', 'components', 'ScannerTop.tsx'), 'utf8');

describe('the event page takes no keyboard focus as its rows arrive (sc-214644)', () => {
  it('draws its scrolling page inside UnofferedFocus', () => {
    expect(eventScreen).toMatch(
      /<UnofferedFocus\s[^>]*>\s*<Screen\s(?:(?!<\/Screen>).)*\{body\}\s*<\/Screen>\s*<\/UnofferedFocus>/su,
    );
  });
});

describe("Tab follows Overview's written order on Android (sc-217675)", () => {
  it('names the bell beside the card as the head of Overview alone', () => {
    expect(eventScreen).toMatch(/headId=\{area === 'overview' \? BELL_ROW_END : undefined\}/u);
    expect(bell).toMatch(/<View nativeID=\{BELL_ROW_END\}>\s*<BellButton \/>/u);
  });
});

describe("Back takes no keyboard focus as the event sidebar's pill arrives (sc-217674)", () => {
  it('draws the sidebar column inside UnofferedFocus in an event', () => {
    expect(appFrame).toMatch(/const column = \(\s*<SidebarColumn\s/u);
    expect(appFrame).toMatch(
      /\{inEvent \? <UnofferedFocus\s[^>]*>\{column\}<\/UnofferedFocus> : column\}/u,
    );
  });
});

describe('Tab leaves an open scan result for ‹ Check-in on Android (sc-222529)', () => {
  it('draws the scanner inside UnofferedFocus, its Back the head', () => {
    expect(scan).toMatch(
      /<UnofferedFocus\s[^>]*headId=\{SCAN_BACK\}[^>]*>\s*<ScannerView\s(?:(?!<\/UnofferedFocus>).)*\/>\s*<\/UnofferedFocus>/su,
    );
    expect(scannerTop).toMatch(
      /<Pressable\s+onPress=\{onBack\}(?:(?!<Glass\s).)*nativeID=\{SCAN_BACK\}/su,
    );
  });
});
