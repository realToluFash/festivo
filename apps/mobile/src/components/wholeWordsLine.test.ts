import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const WHOLE_WORDS = /<(WholeWords|Title|CappedWholeWords|BodyTitle|ScaledWords)(?=[\s/>])/gu;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [path] : [];
  });
}

function balanced(source: string, open: number): string {
  let depth = 0;
  for (let at = open; at < source.length; at++) {
    if (source[at] === '{') depth++;
    if (source[at] === '}' && --depth === 0) return source.slice(open, at + 1);
  }
  throw new Error(`unbalanced braces from ${open}`);
}

function openingTag(source: string, from: number): string {
  let depth = 0;
  for (let at = from; at < source.length; at++) {
    if (source[at] === '{') depth++;
    if (source[at] === '}') depth--;
    if (source[at] === '>' && depth === 0) return source.slice(from, at + 1);
  }
  throw new Error(`unclosed tag from ${from}`);
}

function block(source: string, start: RegExp): string | null {
  const found = start.exec(source);
  if (found == null) return null;
  const open = source.indexOf('{', found.index + found[0].length - 1);
  return open < 0 ? null : balanced(source, open);
}

function imported(source: string, file: string, name: string): string | null {
  const from = new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '([^']+)'`, 'u').exec(source);
  if (from?.[1] == null || !from[1].startsWith('.')) return null;
  const module = readFileSync(resolve(dirname(file), from[1]), 'utf8');
  return block(module, new RegExp(`export const ${name}(?:: [^=]+)? = \\{`, 'u'));
}

/** Every style a whole-words text is given, as its source spells it, with the file it was found in. */
function stylesGiven(): { where: string; style: string }[] {
  return sources('src').flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    return [...source.matchAll(WHOLE_WORDS)].flatMap((tag) => {
      const opening = openingTag(source, tag.index);
      const at = opening.indexOf('style={');
      if (at < 0) return [];
      const expression = balanced(opening, at + 'style='.length);
      const where = `${file}:${source.slice(0, tag.index).split('\n').length}`;
      const named = [...expression.matchAll(/(?<![.\w])(styles\.)?([A-Za-z_]\w*)/gu)].flatMap(
        ([, sheet, name]) => {
          if (name == null) return [];
          const style =
            sheet != null
              ? block(source, new RegExp(`\\n\\s+${name}: \\{`, 'u'))
              : (block(source, new RegExp(`const ${name}(?:: [^=]+)? = \\{`, 'u')) ??
                imported(source, file, name));
          return style == null ? [] : [{ where: `${where} ${sheet ?? ''}${name}`, style }];
        },
      );
      return [{ where, style: expression }, ...named];
    });
  });
}

describe('whole words take their line from line, never a lineHeight in a style (sc-131078)', () => {
  const given = stylesGiven();

  it('finds the styles the callers give, the shared top title among them', () => {
    expect(given.some(({ where }) => /ListTop\.tsx:\d+ topTitle$/u.test(where))).toBe(true);
    expect(given.some(({ where }) => /\sstyles\.\w+$/u.test(where))).toBe(true);
  });

  it.each(given.map(({ where, style }) => [where, style]))(
    '%s sets no lineHeight',
    (_where, style) => {
      expect(style).not.toMatch(/\blineHeight\b/u);
    },
  );
});
