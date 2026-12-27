#!/usr/bin/env node
// Writes services/api/phpunit.xml, which PHPUnit reads in place of the dist file and
// git ignores: one part of the suite's files. `--shard 2/4` is the second of four shards,
// and `--shard "seating print 2/4"` is a quarter of the tests of a file that runs apart.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'services/api';
// One process runs a file, so a file slower than a whole shard is no shard's to hold:
// its tests are dealt out to runners of their own, and PHPUnit's --filter picks them.
// `off` keeps a file out of every shard and off the workflow's matrix: no runner runs it.
export const APART = {
  // Off at the owner's word (sc-184415); its four parts come back with `off` removed.
  'seating print': { file: 'tests/Functional/SeatingPrintTest.php', parts: 4, off: true },
};
const MARK = '<!-- One shard of the suite, written by scripts/api-test-shard.mjs. -->';

export function shardOf(files, index, total) {
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total)
    throw new Error(`--shard takes i/n with 1 <= i <= n, not ${index}/${total}`);
  const apart = Object.values(APART).map((part) => part.file);
  return [...files]
    .filter((file) => !apart.includes(file))
    .sort()
    .filter((_file, at) => at % total === index - 1);
}

export function testMethods(source) {
  const methods = [
    ...source.matchAll(/#\[Test\](?:\s*#\[[^\n]*\])*\s*public function (\w+)\(/g),
  ].map((match) => match[1]);
  if (methods.length === 0 || methods.length !== source.split('#[Test]').length - 1)
    throw new Error('a #[Test] whose method this cannot read would run on no runner');
  return methods;
}

export function methodsOf(methods, index, total) {
  return [...methods].sort().filter((_method, at) => at % total === index - 1);
}

export const filterFor = (methods) => `/::(${methods.join('|')})( with data set .*)?$/`;

export function partOf(files, part, read = (file) => readFileSync(join(API, file), 'utf8')) {
  const [, name, split] = part.match(/^(?:(.+) )?(\d+\/\d+)$/) ?? [];
  const [index, total] = (split ?? '').split('/').map(Number);
  if (name == null) return { files: shardOf(files, index, total) };
  const apart = APART[name];
  if (apart == null) throw new Error(`no part runs apart as "${name}"`);
  if (!files.includes(apart.file)) throw new Error(`${name} names ${apart.file}, which is gone`);
  if (total !== apart.parts || !Number.isInteger(index) || index < 1 || index > total)
    throw new Error(`${name} runs in ${apart.parts} parts, so ${index}/${total} is none of them`);
  return { files: [apart.file], methods: methodsOf(testMethods(read(apart.file)), index, total) };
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
    throw new Error('usage: api-test-shard.mjs --shard i/n, or "name i/n" for a file apart');
  const target = join(API, 'phpunit.xml');
  if (existsSync(target) && !readFileSync(target, 'utf8').includes(MARK))
    throw new Error(`${target} is somebody's own configuration; not overwriting it`);
  const all = testFiles();
  const { files, methods } = partOf(all, part);
  writeFileSync(target, shardConfig(readFileSync(join(API, 'phpunit.dist.xml'), 'utf8'), files));
  console.log(`${target}: ${files.length} of ${all.length} test files, ${part}`);
  if (methods != null) {
    console.log(`${methods.length} of its tests, by --filter`);
    if (process.env.GITHUB_ENV != null)
      appendFileSync(process.env.GITHUB_ENV, `API_TEST_FILTER=${filterFor(methods)}\n`);
  }
}
