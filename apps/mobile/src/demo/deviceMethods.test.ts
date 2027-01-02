import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

const sources = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/u.test(name) && !name.includes('.test.'))
    .map((name) => join(folder, name));

it('calls no list method that the app’s engine on a phone lacks', () => {
  const calls = [...sources('src/demo'), ...sources('app/demo')].filter((path) =>
    /\.(toSorted|toReversed|toSpliced)\(/u.test(readFileSync(path, 'utf8')),
  );

  expect(calls, 'A browser and these tests have it; Hermes does not. Copy the list first.').toEqual(
    [],
  );
});
