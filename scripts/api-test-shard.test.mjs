import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  APART,
  filterFor,
  methodsOf,
  partOf,
  shardConfig,
  shardOf,
  testFiles,
  testMethods,
} from './api-test-shard.mjs';

describe('the API suite, split into shards, loses no test file', () => {
  const files = testFiles();
  const dist = readFileSync('services/api/phpunit.dist.xml', 'utf8');

  it('finds the suite', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files).toContain('tests/Unit/ActorReadableTest.php');
    expect(files.filter((file) => !/^tests\/.+Test\.php$/.test(file))).toEqual([]);
  });

  const apart = Object.values(APART).map((part) => part.file);

  it.each([1, 2, 3, 6, 7])(
    '%i shards and the parts apart hold every file exactly once',
    (total) => {
      const shards = Array.from({ length: total }, (_unused, at) => shardOf(files, at + 1, total));
      const sizes = shards.map((shard) => shard.length);

      expect([...shards.flat(), ...apart].sort()).toEqual([...files].sort());
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    },
  );

  it.each(Object.entries(APART))(
    '%s: every test of the file is in exactly one part',
    (name, apart) => {
      const source = readFileSync(`services/api/${apart.file}`, 'utf8');
      const parts = Array.from({ length: apart.parts }, (_unused, at) =>
        partOf(files, `${name} ${at + 1}/${apart.parts}`),
      );
      const methods = parts.flatMap((part) => part.methods);

      expect(parts.map((part) => part.files)).toEqual(parts.map(() => [apart.file]));
      expect(methods.length).toBe(source.split('#[Test]').length - 1);
      expect([...methods].sort()).toEqual([...new Set(testMethods(source))].sort());
    },
  );

  it('a test under another attribute is read, and one this cannot read is refused', () => {
    const read =
      "#[Test]\n    #[DataProvider('papers')]\n    public function b(string $p): void {}";

    expect(testMethods(`#[Test]\n    public function a(): void {}\n${read}`)).toEqual(['a', 'b']);
    expect(() => testMethods('#[Test]\n    function a(): void {}')).toThrow('on no runner');
  });

  it('the filter matches a test and its data sets, and no test it merely starts', () => {
    const filter = new RegExp(filterFor(methodsOf(['b', 'a', 'c'], 1, 2)).slice(1, -1));

    expect(filter.source).toContain('(a|c)');
    expect(filter.test('App\\Tests\\Functional\\SeatingPrintTest::a')).toBe(true);
    expect(filter.test('App\\Tests\\Functional\\SeatingPrintTest::c with data set #1')).toBe(true);
    expect(filter.test('App\\Tests\\Functional\\SeatingPrintTest::ab')).toBe(false);
    expect(filter.test('App\\Tests\\Functional\\SeatingPrintTest::b')).toBe(false);
  });

  it('a part of a file apart that the file is not split into, or a file that is gone, is refused', () => {
    expect(() => partOf(files, 'seating print 1/3')).toThrow('none of them');
    expect(() => partOf(files, 'seating print 5/4')).toThrow('none of them');
    expect(() => partOf(files, 'floor print 1/4')).toThrow('no part runs apart');
    expect(() => partOf([], 'seating print 1/4')).toThrow('which is gone');
  });

  it('the order the files arrive in does not move a file to another shard', () => {
    expect(shardOf([...files].reverse(), 2, 3)).toEqual(shardOf(files, 2, 3));
    expect(partOf(files, '2/3').files).toEqual(shardOf(files, 2, 3));
  });

  it.each([
    [0, 3],
    [4, 3],
    [Number.NaN, 3],
    [1, Number.NaN],
  ])('shard %s/%s is refused', (index, total) => {
    expect(() => shardOf(files, index, total)).toThrow('--shard takes i/n');
  });

  it('the configuration names the shard and changes nothing else', () => {
    const shard = shardOf(files, 1, 3);
    const config = shardConfig(dist, shard);

    expect(config).not.toContain('<directory>tests</directory>');
    expect(config.match(/<file>/g)).toHaveLength(shard.length);
    expect(config).toContain(`<file>${shard[0]}</file>`);
    expect(config.split('<testsuites>')[0]).toContain(dist.split('<testsuites>')[0]);
    expect(config.split('</testsuites>')[1]).toBe(dist.split('</testsuites>')[1]);
  });

  it('a shard with no files is refused', () => {
    expect(() => shardConfig(dist, [])).toThrow('no test files');
  });

  it('the workflow runs every shard it splits into, and every part of every file apart that is on', () => {
    const workflow = readFileSync('.github/workflows/pull-request.yml', 'utf8');
    const api = workflow.slice(workflow.indexOf('\n  api:'), workflow.indexOf('\n  api-checks:'));
    const parts = api
      .match(/part:\s*\[([^\]]+)\]/)[1]
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const total = Number(parts[0].split('/')[1]);
    const of = (count, name = '') =>
      Array.from({ length: count }, (_unused, at) => `${name}${at + 1}/${count}`);

    expect(parts).toEqual([
      ...of(total),
      ...Object.entries(APART)
        .filter(([, apart]) => !apart.off)
        .flatMap(([name, apart]) => of(apart.parts, `${name} `)),
    ]);
  });
});
