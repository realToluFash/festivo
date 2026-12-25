import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const prefixIn = (path) => read(path).match(/const string PREFIX = '([^']+)'/)[1];

describe('an old version of a prepared export (sc-209171)', () => {
  const { Rules } = JSON.parse(read('deploy/storage/private-lifecycle.json'));
  const local = JSON.parse(
    read('infra/storage/ready.d/buckets.sh').match(/^ {2}'(\{"Rules".*\})'$/m)[1],
  ).Rules;

  it.each([
    'services/api/src/Domain/Organisation/AuditLog/AuditExports.php',
    'services/api/src/Domain/Organisation/Export/OrganisationExports.php',
    'services/api/src/Domain/Guest/TheirData/TheirDataExports.php',
  ])('expires a day after its deletion, where %s keeps its files', (owner) => {
    for (const rules of [Rules, local]) {
      const rule = rules.find(({ Filter }) => Filter.Prefix === prefixIn(owner));
      expect(rule).toMatchObject({
        Status: 'Enabled',
        NoncurrentVersionExpiration: { NoncurrentDays: 1 },
      });
    }
  });
});
