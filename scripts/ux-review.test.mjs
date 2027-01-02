import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DEMO_HEADING,
  HEADINGS,
  Refused,
  build,
  chrome,
  compared,
  missingHeadings,
  previewWidth,
  slug,
} from './ux-review.mjs';

const README = [...HEADINGS, DEMO_HEADING].map((heading) => `## ${heading}\n\nWords.\n`).join('\n');
const hasChrome = (() => {
  try {
    return Boolean(chrome());
  } catch {
    return false;
  }
})();

const frame = (label, colour, style = '') =>
  `<div><p>${label} caption</p><div data-screen-label="${label}" style="width:120px;height:80px;background:${colour};${style}"></div></div>`;
const board = (...frames) =>
  `<!doctype html><html><body><x-dc><div style="width:600px">${frames.join('')}</div></x-dc></body></html>`;

describe('ux-review', () => {
  let at;
  beforeEach(() => {
    at = mkdtempSync(join(tmpdir(), 'ux-review-test-'));
    mkdirSync(join(at, 'boards'));
    mkdirSync(join(at, 'shots'));
    writeFileSync(join(at, 'README.md'), README);
    writeFileSync(join(at, 'shots', 'phone-sent.png'), 'a picture');
  });
  afterEach(() => rmSync(at, { recursive: true, force: true }));

  const round = (more) =>
    build({
      story: 'sc-7',
      stage: 'demo',
      readme: join(at, 'README.md'),
      root: join(at, 'reviews'),
      say: () => {},
      ...more,
    });
  const manifest = (made) => JSON.parse(readFileSync(join(made.folder, 'manifest.json'), 'utf8'));

  it('names a file after its label', () => {
    expect(slug('PHONE · 390 × 844 · Déjà vu, folded')).toBe('phone-390x844-deja-vu-folded');
  });

  it('opens a board at the width it was drawn for', () => {
    expect(previewWidth(`data-props='{"$preview":{"width":1280,"height":800}}'`)).toBe(1280);
    expect(previewWidth('')).toBe(4400);
  });

  it('says which headings a README lacks', () => {
    expect(missingHeadings(README)).toEqual([]);
    expect(missingHeadings('# Scope\n### decide\n')).toEqual(HEADINGS.slice(2));
    const drawing = HEADINGS.map((heading) => `# ${heading}`).join('\n');
    expect(missingHeadings(drawing, 'demo')).toEqual([]);
    expect(missingHeadings(drawing, 'implementation')).toEqual([DEMO_HEADING]);
  });

  it('tells a changed file from one that stayed the same', () => {
    const file = (path, sha256) => ({ path, sha256 });
    const { files, removed } = compared([file('a', '1'), file('b', '2'), file('c', '3')], {
      files: [file('a', '1'), file('b', 'old'), file('gone', '4')],
    });
    expect(files.map(({ since }) => since)).toEqual(['same', 'changed', 'new']);
    expect(removed).toEqual(['gone']);
  });

  it.each([
    [{ story: '7' }, 'name the story'],
    [{ stage: 'done' }, '--stage is'],
    [{}, 'nothing to review'],
    [{ stage: 'implementation', boards: 'boards' }, 'give its --captures'],
    [{ boards: 'boards' }, 'no *.dc.html board'],
  ])('refuses %j and leaves no round behind', async (more, why) => {
    const given = more.boards ? { ...more, boards: join(at, more.boards) } : more;
    await expect(round(given)).rejects.toThrow(Refused);
    await expect(round(given)).rejects.toThrow(why);
    expect(readdirSync(at)).not.toContain('reviews');
  });

  it('refuses a templated board without the script that draws it', async () => {
    writeFileSync(join(at, 'boards', 'A.dc.html'), board('<sc-if value="{{ open }}"></sc-if>'));
    await expect(round({ boards: join(at, 'boards') })).rejects.toThrow('support.js');
  });

  it('numbers each round and compares it with the last', async () => {
    const first = await round({ captures: join(at, 'shots') });
    writeFileSync(join(at, 'shots', 'web-sent.png'), 'another');
    const second = await round({ captures: join(at, 'shots'), stage: 'implementation' });
    expect([first.round, second.round]).toEqual(['R1', 'R2']);
    expect(manifest(second)).toMatchObject({ story: 'sc-7', since: 'R1', stage: 'implementation' });
    expect(manifest(second).files.map(({ path, since }) => [path, since])).toEqual([
      ['README.md', 'same'],
      ['demo/phone-sent.png', 'same'],
      ['demo/web-sent.png', 'new'],
    ]);
  });

  it('packs a demo round with the newest boards and without its captures', async () => {
    const first = await round({ captures: join(at, 'shots') });
    expect(first.pack).toBeNull();
    mkdirSync(join(first.folder, 'screens', 'Pill'), { recursive: true });
    writeFileSync(join(first.folder, 'screens', 'Pill', '01-phone.png'), 'a board');
    const { pack } = await round({ captures: join(at, 'shots'), stage: 'implementation' });
    expect(pack).toBe(join(at, 'reviews', 'sc-7', 'sc-7-R2.tgz'));
    const held = execFileSync('tar', ['-tzf', pack], { encoding: 'utf8' }).trim().split('\n');
    expect(held.filter((name) => !name.endsWith('/')).sort()).toEqual([
      'R1/manifest.json',
      'R1/screens/Pill/01-phone.png',
      'R2/README.md',
      'R2/manifest.json',
    ]);
  });

  it.skipIf(!hasChrome)(
    'renders each frame at its own size, and says which is hidden',
    async () => {
      writeFileSync(
        join(at, 'boards', 'Pill.dc.html'),
        board(frame('PHONE · Sent', 'green'), frame('PHONE · Off', 'red', 'display:none')),
      );
      writeFileSync(join(at, 'boards', 'Pill-fd.dc.html'), board('<p>Reference</p>'));
      const made = await round({ boards: join(at, 'boards') });
      const { files, warnings } = manifest(made);
      const shots = files.filter(({ path }) => path.startsWith('screens/'));
      expect(shots).toMatchObject([
        { path: 'screens/Pill-fd/01-whole-board.png' },
        {
          path: 'screens/Pill/01-phone-sent.png',
          label: 'PHONE · Sent',
          caption: 'PHONE · Sent caption',
          width: 120,
          height: 80,
          scale: 2,
        },
      ]);
      const png = readFileSync(join(made.folder, 'screens/Pill/01-phone-sent.png'));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([240, 160]);
      expect(warnings).toContain('Pill: "PHONE · Off" is hidden at rest, so it has no image');
    },
    30_000,
  );
});
