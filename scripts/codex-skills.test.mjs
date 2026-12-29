import { existsSync, lstatSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const claude = join(root, '.claude/skills');
const agents = join(root, '.agents/skills');

const names = (dir) => readdirSync(dir).sort();

describe('the skills Codex can find', () => {
  it.each(names(claude))('%s is under .agents/skills, from the same source', (name) => {
    expect(existsSync(join(agents, name, 'SKILL.md'))).toBe(true);
    expect(realpathSync(join(agents, name))).toBe(realpathSync(join(claude, name)));
  });

  it('holds no skill that .claude/skills lacks', () => {
    expect(names(agents).filter((name) => !names(claude).includes(name))).toEqual([]);
  });

  it('links each house skill rather than copying it', () => {
    const copied = names(agents).filter(
      (name) =>
        !lstatSync(join(agents, name)).isSymbolicLink() &&
        !lstatSync(join(claude, name)).isSymbolicLink(),
    );
    expect(copied).toEqual([]);
    expect(readlinkSync(join(agents, 'making-commits'))).toBe(
      '../../.claude/skills/making-commits',
    );
  });
});
