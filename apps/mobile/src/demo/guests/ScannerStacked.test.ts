import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const scanner = readFileSync(join('src', 'demo', 'guests', 'Scanner.tsx'), 'utf8');
const top = readFileSync(join('src', 'components', 'ScannerTop.tsx'), 'utf8');

describe('the demo scanner’s top at the accessibility text sizes (sc-213264, sc-213380)', () => {
  it('stacks at those sizes on every layout', () => {
    expect(scanner).toMatch(/const stacked = useAccessibilitySizes\(\);/u);
    expect(scanner).toMatch(/\) : stacked \? \(\s*<StackedTop\s/u);
    expect(scanner).toMatch(
      /\{stacked \? \(\s*<StackedTop \{\.\.\.names\} count=[\s\S]*?\) : \(\s*<CameraTop \{\.\.\.names\} landscape /u,
    );
    expect(scanner).toMatch(/const phoneStacked = stacked && !portrait;/u);
    expect(scanner).toMatch(/\{phoneStacked \? \(\s*<PhoneStackedTop\s/u);
  });

  it('lets the back, the count and the hint grow with their words', () => {
    expect(top).toMatch(/<GlassBack label=\{back\} onBack=\{onBack\} grows \/>/u);
    expect(scanner).toMatch(/<CountChip words=\{[^}]*\} grows=\{stacked\} \/>/u);
    expect(scanner.match(/<Hint words=\{W\.pointAtCode\} grows=\{stacked\} \/>/gu)).toHaveLength(2);
    expect(scanner).toMatch(
      /hint=\{camera && result == null \? <Hint words=\{W\.pointAtCode\} grows \/> : null\}/u,
    );
    expect(top.match(/<Glass height=\{(?:36|44|HINT)\} grows=\{grows\}/gu)).toHaveLength(3);
  });

  it('keeps the title whole beside the back, so the count is what wraps', () => {
    expect(top).toMatch(/style=\{\[styles\.white, styles\.stackedTitle\]\}/u);
    expect(top).toMatch(/stackedTitle: \{ flexGrow: 1, flexShrink: 0 \},/u);
  });

  it('puts the event’s card last on an iPad on its side, so the strip and the result lead', () => {
    expect(scanner).toMatch(
      /\{!stacked && card\}\s*\{strip\}\s*\{warning\}\s*\{panel \?\? [\s\S]*?\{stacked && card\}\s*<\/ScrollView>/u,
    );
  });

  it('gives the offline strip the full width', () => {
    expect(scanner).toMatch(/fits=\{layout === 'portrait' && !stacked\}/u);
  });

  it('scrolls the strip, the warning and the hint on a phone, above the viewfinder', () => {
    const under =
      /<ScrollView(?:(?!<\/ScrollView>)[\s\S])*?testID="scan\.stackedUnder"\s*>([\s\S]*?)<\/ScrollView>/u;
    const scrolled = under.exec(top)?.[1] ?? '';
    expect(scrolled).toMatch(/\{strip\}\s*\{warning\}\s*\{hint != null && [\s\S]*?\{hint\}/u);
    expect(top).toMatch(/phoneUnder: \{ flexGrow: 0, flexShrink: 1, /u);
  });

  it('keeps a phone’s viewfinder at its least height, clear of the bottom inset', () => {
    expect(scanner).toMatch(/const phoneFoot = Math\.max\(insets\.bottom, tokens\.spaceMd\);/u);
    expect(scanner).toMatch(
      /phoneStacked && \{\s*flexBasis: 0,\s*minHeight: PHONE_FINDER_LEAST \+ tokens\.spaceMd \+ phoneFoot,\s*paddingBottom: phoneFoot,\s*\}/u,
    );
    expect(scanner).toMatch(/phoneStackedFinder\(phoneRoom - tokens\.spaceMd - phoneFoot\)/u);
  });

  it('sizes the viewfinder and starts the result under the stacked top', () => {
    expect(scanner).toMatch(/: stacked\s*\? stackedFinder\(height\)\s*: /u);
    expect(scanner).toMatch(/phoneStacked\s*\? phoneStackedFinder\(phoneRoom - /u);
    expect(scanner).toMatch(/onNamesBottom=\{setStackedBottom\}/u);
    expect(scanner).toMatch(/onBottom=\{setStackedBottom\}/u);
    expect(scanner).toMatch(/top: \(stacked \? stackedBottom : /u);
  });
});

describe('the demo scanner’s result at the accessibility text sizes (sc-213380)', () => {
  it('puts Arrived and Undo arrival under the words, so the name keeps the width', () => {
    expect(scanner).toMatch(/<ArrivedButton name=\{p\.name\} big=\{big\} under=\{grown\}/u);
    expect(scanner.match(/\{grown && trailOf\((?:host|p)\)\}\s*<\/View>/gu)).toHaveLength(2);
    expect(scanner.match(/<\/View>\s*\{!grown && trailOf\((?:host|p)\)\}/gu)).toHaveLength(2);
  });

  it('grows every action with its label', () => {
    const pills = scanner.match(/<Pill\s[\s\S]*?\/>/gu) ?? [];
    expect(pills).toHaveLength(4);
    for (const pill of pills) expect(pill).toContain('grows={grown}');
  });
});
