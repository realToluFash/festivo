#!/usr/bin/env node
// Writes services/api/phpunit.xml, which PHPUnit reads in place of the dist file and
// git ignores: one part of the suite's files. `--shard 2/6` is the second of six shards,
// and `--shard "seating print"` is a file that runs apart, in a job of its own.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'services/api';
// One process runs a file, so a file slower than a whole shard is no shard's to hold.
export const APART = { 'seating print': ['tests/Functional/SeatingPrintTest.php'] };
// Apart, and for now in no CI job at all: it takes twenty minutes. Its fix puts it back.
export const PARKED = ['seating print'];
const MARK = '<!-- One shard of the suite, written by scripts/api-test-shard.mjs. -->';

export function shardOf(files, index, total) {
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total)
    throw new Error(`--shard takes i/n with 1 <= i <= n, not ${index}/${total}`);
  const apart = Object.values(APART).flat();
  return [...files]
    .filter((file) => !apart.includes(file))
    .sort()
    .filter((_file, at) => at % total === index - 1);
}

export function partOf(files, part) {
  if (part in APART) {
    const missing = APART[part].filter((file) => !files.includes(file));
    if (missing.length > 0) throw new Error(`${part} names ${missing.join(', ')}, which is gone`);
    return APART[part];
  }
  const [index, total] = part.split('/').map(Number);
  return shardOf(files, index, total);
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
  const part = process.argv[at + 1] ?? '';
  if (at === -1)
    throw new Error('usage: api-test-shard.mjs --shard i/n, or a part that runs apart');
  const target = join(API, 'phpunit.xml');
  if (existsSync(target) && !readFileSync(target, 'utf8').includes(MARK))
    throw new Error(`${target} is somebody's own configuration; not overwriting it`);
  const all = testFiles();
  const files = partOf(all, part);
  writeFileSync(target, shardConfig(readFileSync(join(API, 'phpunit.dist.xml'), 'utf8'), files));
  console.log(`${target}: ${files.length} of ${all.length} test files, ${part}`);
}
