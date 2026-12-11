import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { APART, PARKED, partOf, shardConfig, shardOf, testFiles } from './api-test-shard.mjs';

describe('the API suite, split into shards, loses no test file', () => {
  const files = testFiles();
  const dist = readFileSync('services/api/phpunit.dist.xml', 'utf8');

  it('finds the suite', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files).toContain('tests/Unit/ActorReadableTest.php');
    expect(files.filter((file) => !/^tests\/.+Test\.php$/.test(file))).toEqual([]);
  });

  const apart = Object.values(APART).flat();

  it.each([1, 2, 3, 6, 7])(
    '%i shards and the parts apart hold every file exactly once',
    (total) => {
      const shards = Array.from({ length: total }, (_unused, at) => shardOf(files, at + 1, total));
      const sizes = shards.map((shard) => shard.length);

      expect([...shards.flat(), ...apart].sort()).toEqual([...files].sort());
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    },
  );

  it('a part that runs apart is its own files, and a file that is gone is refused', () => {
    expect(partOf(files, 'seating print')).toEqual(APART['seating print']);
    expect(() => partOf([], 'seating print')).toThrow('which is gone');
  });

  it('the order the files arrive in does not move a file to another shard', () => {
    expect(shardOf([...files].reverse(), 2, 3)).toEqual(shardOf(files, 2, 3));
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

  it('the workflow runs every shard it splits into, and every part apart that is not parked', () => {
    const workflow = readFileSync('.github/workflows/pull-request.yml', 'utf8');
    const api = workflow.slice(workflow.indexOf('\n  api:'), workflow.indexOf('\n  web:'));
    const parts = api.match(/part: \[([^\]]+)\]/)[1].split(', ');
    const total = Number(parts[0].split('/')[1]);
    const shards = Array.from({ length: total }, (_unused, at) => `${at + 1}/${total}`);

    expect(parts).toEqual([
      ...shards,
      ...Object.keys(APART).filter((part) => !PARKED.includes(part)),
    ]);
    expect(PARKED.filter((part) => !(part in APART))).toEqual([]);
  });
});
