import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { shardConfig, shardOf, testFiles } from './api-test-shard.mjs';

/**
 * The failure this guards is the quiet one: a test file in no shard stops
 * running, and every shard still goes green.
 */
describe('the API suite, split into shards', () => {
  const files = testFiles();
  const dist = readFileSync('services/api/phpunit.dist.xml', 'utf8');

  it('finds the suite', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files).toContain('tests/Unit/ActorReadableTest.php');
    expect(files.filter((file) => !/^tests\/.+Test\.php$/.test(file))).toEqual([]);
  });

  it.each([1, 2, 3, 4, 7])('%i shards hold every file exactly once', (total) => {
    const shards = Array.from({ length: total }, (_unused, at) => shardOf(files, at + 1, total));

    expect(shards.flat().sort()).toEqual([...files].sort());
    expect(
      Math.max(...shards.map((s) => s.length)) - Math.min(...shards.map((s) => s.length)),
    ).toBeLessThanOrEqual(1);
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

  it('the workflow runs every shard it splits into', () => {
    const workflow = readFileSync('.github/workflows/pull-request.yml', 'utf8');
    const total = Number(
      workflow.match(/api-test-shard\.mjs --shard \$\{\{ matrix\.shard \}\}\/(\d+)/)[1],
    );
    const api = workflow.slice(workflow.indexOf('\n  api:'), workflow.indexOf('\n  web:'));

    expect(api).toContain(
      `shard: [${Array.from({ length: total }, (_unused, at) => at + 1).join(', ')}]`,
    );
  });
});
