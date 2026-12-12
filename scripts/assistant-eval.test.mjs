import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { contexts, keyPath, refusal, settingFlags } from './assistant-eval.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const allowed = {
  env: {},
  context: 'organiser',
  key: 'sk-test',
  path: '/home/o/.config/soirely/assistant-test.key',
  known: ['organiser'],
};

describe('an evaluation run', () => {
  it('reads the key from its one file', () => {
    expect(keyPath('/home/o')).toBe('/home/o/.config/soirely/assistant-test.key');
  });

  it('goes ahead with a known context and a key', () => {
    expect(refusal(allowed)).toBeNull();
  });

  it.each([
    ['in CI', { env: { CI: 'true' } }, 'Evaluation runs never run in CI.'],
    ['with no context', { context: '' }, 'No context named "". The contexts are: organiser.'],
    [
      'with an unknown context',
      { context: 'seating' },
      'No context named "seating". The contexts are: organiser.',
    ],
    [
      'with no key file',
      { key: null },
      'No assistant test key at /home/o/.config/soirely/assistant-test.key, or it is empty.',
    ],
    [
      'with an empty key file',
      { key: ' \n' },
      'No assistant test key at /home/o/.config/soirely/assistant-test.key, or it is empty.',
    ],
  ])('is refused %s, in one line', (_name, change, line) => {
    expect(refusal({ ...allowed, ...change })).toBe(line);
  });

  it('is run by no workflow', () => {
    const workflows = readdirSync(join(root, '.github/workflows'));

    for (const workflow of workflows) {
      expect(read(`.github/workflows/${workflow}`), workflow).not.toMatch(/assistant-eval/);
    }
  });
});

describe('the assistant doc', () => {
  it('names every context and its prompt file', () => {
    const doc = read('docs/architecture/assistant.md');

    expect(contexts()).not.toEqual([]);

    for (const context of contexts()) {
      expect(doc).toContain(`\`${context}\``);
      expect(doc).toContain(`services/api/src/Enum/AssistantContext/${context}.md`);
    }
  });
});

describe('the pull request template', () => {
  it('asks for the evaluation report when a prompt or a model changes', () => {
    expect(read('.github/pull_request_template.md')).toMatch(/evaluation report/);
  });
});

describe('the setting a run is for', () => {
  it('hands the caller’s model and effort to the command, and nothing else', () => {
    expect(
      settingFlags({ ASSISTANT_MODEL: 'claude-haiku-5-5', ASSISTANT_EFFORT: 'medium', OTHER: 'x' }),
    ).toEqual(['-e', 'ASSISTANT_MODEL=claude-haiku-5-5', '-e', 'ASSISTANT_EFFORT=medium']);
  });

  it('leaves the stack’s own setting when the caller sets none', () => {
    expect(settingFlags({ ASSISTANT_MODEL: '' })).toEqual([]);
  });
});
