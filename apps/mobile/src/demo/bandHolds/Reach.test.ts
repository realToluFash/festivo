import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const reach = readFileSync(join('src', 'demo', 'bandHolds', 'Reach.tsx'), 'utf8');

function between(from: string, to: string): string {
  const start = reach.indexOf(from);
  const end = reach.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`Reach.tsx has no ${from} before ${to}`);

  return reach.slice(start, end);
}

describe('the count of loads out, which shows Refreshing… (sc-188919)', () => {
  it('goes up as a load starts and down as it comes back', () => {
    expect(between('const reloadNow =', '[reload],')).toMatch(
      /setLoadsOut\(\(out\) => out \+ 1\);\s*reload\(\.\.\.load\);/u,
    );
    expect(between('const reload =', 'const reloadNow =')).toContain(
      'setLoadsOut((out) => out - 1);',
    );
    expect(reach).toContain('reloading: loadsOut > 0,');
  });

  it.each([
    ['a pull', 'refresh: () => {', 'onAnswered:', 'pulled'],
    ['Try again', 'tryAgain: () =>\n', 'onBandBounds,', 'pressed'],
    ['the connection coming back', 'const setDevice =', 'const setSoirely =', 'itself'],
    ['Soirely answering again', 'const setSoirely =', 'return (', 'itself'],
  ])('counts the load from %s', (_, from, to, how) => {
    expect(between(from, to)).toContain(`reloadNow('${how}'`);
  });

  it('starts at one for the load a page opens with, the only one not counted as it starts', () => {
    expect(reach.match(/\breload\('\w+'/gu)).toEqual(["reload('reopened'"]);
    expect(reach).toContain('if (session.carried) reload(');
    expect(reach).toContain('useState(session.carried ? 1 : 0)');
  });
});
