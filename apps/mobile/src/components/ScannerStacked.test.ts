import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const scanner = readFileSync(join('src', 'components', 'ScannerView.tsx'), 'utf8');
const top = readFileSync(join('src', 'components', 'ScannerTop.tsx'), 'utf8');

describe('the scanner’s top on an upright iPad at the accessibility text sizes (sc-213264)', () => {
  it('stacks at those sizes, a phone in its own way', () => {
    expect(scanner).toMatch(/const portrait = kind === 'tabletPortrait';/u);
    expect(scanner).toMatch(/const stacked = useAccessibilitySizes\(\);/u);
    expect(scanner).toMatch(/const phoneStacked = stacked && kind === 'phone';/u);
    expect(scanner).toMatch(/\) : stacked \? \(\s*<StackedTop\s/u);
  });

  it('lets the back, the count and the hint grow with their words', () => {
    expect(top).toMatch(/<GlassBack label=\{back\} onBack=\{onBack\} grows \/>/u);
    expect(scanner).toMatch(/<CountChip words=\{countWords\} grows=\{stacked\} \/>/u);
    expect(scanner).toMatch(
      /\{!paused && !phoneStacked && <Hint words=\{pointAtCode\} grows=\{stacked\} \/>\}/u,
    );
    expect(top.match(/<Glass height=\{(?:36|44|HINT)\} grows=\{grows\}/gu)).toHaveLength(3);
  });

  it('keeps the title whole beside the back, so the count is what wraps', () => {
    expect(top).toMatch(/style=\{\[styles\.white, styles\.stackedTitle\]\}/u);
    expect(top).toMatch(/stackedTitle: \{ flexGrow: 1, flexShrink: 0 \},/u);
  });

  it('gives the offline strip the full width under the header', () => {
    expect(scanner).toMatch(/fits=\{portrait && !stacked\}/u);
    expect(top).toMatch(/\{count\}\s*<\/View>\s*\{strip\}\s*\{warning != null && \(/u);
  });

  it('sizes the viewfinder and starts the result under the stacked top', () => {
    expect(scanner).toMatch(/: stacked\s*\? stackedFinder\(height\)\s*: /u);
    expect(scanner).toMatch(/styles\.room,\s*stacked && styles\.stackedRoom,/u);
    expect(scanner).toMatch(/onBottom=\{setStackedBottom\}/u);
    expect(scanner).toMatch(/top: \(stacked \? stackedBottom : /u);
  });
});
