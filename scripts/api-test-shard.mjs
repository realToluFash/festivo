#!/usr/bin/env node
// Writes services/api/phpunit.xml, which PHPUnit reads in place of the dist file and
// git ignores: one shard of the suite's files. `--shard 2/4` is the second of four.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'services/api';
const MARK = '<!-- One shard of the suite, written by scripts/api-test-shard.mjs. -->';

export function shardOf(files, index, total) {
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total)
    throw new Error(`--shard takes i/n with 1 <= i <= n, not ${index}/${total}`);
  return [...files].sort().filter((_file, at) => at % total === index - 1);
}

export function shardConfig(dist, files) {
  const suites = /<testsuites>[\s\S]*?<\/testsuites>/g;
  if ((dist.match(suites) ?? []).length !== 1)
    throw new Error('phpunit.dist.xml does not hold exactly one <testsuites> block');
  if (files.length === 0) throw new Error('a shard with no test files would pass by running none');
  const lines = files.map((file) => `            <file>${file}</file>`).join('\n');
  return dist.replace(
    suites,
    `${MARK}\n    <testsuites>\n        <testsuite name="Project Test Suite">\n${lines}\n        </testsuite>\n    </testsuites>`,
  );
}

/** What `<directory>tests</directory>` finds: every *Test.php under tests. */
export function testFiles(root = API) {
  return readdirSync(join(root, 'tests'), { recursive: true })
    .map((file) => `tests/${file.split('\\').join('/')}`)
    .filter((file) => file.endsWith('Test.php'));
}

if (process.argv[1] != null && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const at = process.argv.indexOf('--shard');
  const [index, total] = (process.argv[at + 1] ?? '').split('/').map(Number);
  if (at === -1) throw new Error('usage: api-test-shard.mjs --shard i/n');
  const target = join(API, 'phpunit.xml');
  if (existsSync(target) && !readFileSync(target, 'utf8').includes(MARK))
    throw new Error(`${target} is somebody's own configuration; not overwriting it`);
  const all = testFiles();
  const files = shardOf(all, index, total);
  writeFileSync(target, shardConfig(readFileSync(join(API, 'phpunit.dist.xml'), 'utf8'), files));
  console.log(`${target}: ${files.length} of ${all.length} test files, shard ${index}/${total}`);
}
