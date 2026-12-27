import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const scanner = readFileSync(join('src', 'demo', 'guests', 'Scanner.tsx'), 'utf8');

describe('the demo scanner’s top on an upright iPad at the accessibility text sizes (sc-213264)', () => {
  it('stacks at those sizes, upright only', () => {
    expect(scanner).toMatch(/const stacked = useAccessibilitySizes\(\) && layout === 'portrait';/u);
    expect(scanner).toMatch(/\{stacked \? \(\s*<StackedTop\s/u);
  });

  it('lets the back, the count and the hint grow with their words', () => {
    expect(scanner).toMatch(/<GlassBack onBack=\{onBack\} grows \/>/u);
    expect(scanner).toMatch(/count=\{showChip && <CountChip \{\.\.\.count\} grows \/>\}/u);
    expect(scanner).toMatch(/<Hint grows=\{stacked\} \/>/u);
    expect(scanner.match(/<Glass height=\{(?:36|44|HINT)\} grows=\{grows\}/gu)).toHaveLength(3);
  });

  it('keeps the title whole beside the back, so the count is what wraps', () => {
    expect(scanner).toMatch(/style=\{\[styles\.white, styles\.stackedTitle\]\}/u);
    expect(scanner).toMatch(/stackedTitle: \{ flexGrow: 1, flexShrink: 0 \},/u);
  });

  it('gives the offline strip the full width', () => {
    expect(scanner).toMatch(/fits=\{layout === 'portrait' && !stacked\}/u);
  });

  it('sizes the viewfinder and starts the result under the stacked top', () => {
    expect(scanner).toMatch(/side=\{stacked \? stackedFinder\(height\) : /u);
    expect(scanner).toMatch(/onBottom=\{setStackedBottom\}/u);
    expect(scanner).toMatch(/top: \(stacked \? stackedBottom : /u);
  });
});
