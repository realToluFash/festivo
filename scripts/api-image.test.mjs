import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const FROM_PECL = ['imagick', 'redis', 'zip'];

describe('services/api/Dockerfile', () => {
  it('names a version for every extension installed from PECL', () => {
    const dockerfile = readFileSync('services/api/Dockerfile', 'utf8');
    const [, list] = dockerfile.match(/^RUN install-php-extensions((?: *\\\n +\S+)+)/m);
    const extensions = list.split(/[\s\\]+/).filter(Boolean);

    for (const name of FROM_PECL) {
      const installed = extensions.filter((extension) => extension.split('-')[0] === name);

      expect(installed).toEqual([expect.stringMatching(/^[a-z]+-\d+\.\d+\.\d+$/)]);
    }
  });
});
