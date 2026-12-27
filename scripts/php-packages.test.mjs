import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { stalePackages } from './qa-env.mjs';

function checkout({ lock, installed }) {
  const root = mkdtempSync(join(tmpdir(), 'php-packages-'));
  mkdirSync(join(root, 'services/api/vendor/composer'), { recursive: true });
  writeFileSync(join(root, 'services/api/composer.lock'), JSON.stringify(lock));
  if (installed) {
    writeFileSync(
      join(root, 'services/api/vendor/composer/installed.json'),
      JSON.stringify({ packages: installed }),
    );
  }
  return root;
}

const saml = { name: 'onelogin/php-saml', version: '4.2.0' };
const psr = { name: 'psr/log', version: '3.0.0' };

describe('the PHP packages a checkout needs', () => {
  it('names a package the lock gained that vendor does not have', () => {
    const root = checkout({ lock: { packages: [psr, saml] }, installed: [psr] });
    expect(stalePackages(root)).toEqual(['onelogin/php-saml']);
  });

  it('names a package whose version moved', () => {
    const root = checkout({
      lock: { packages: [psr] },
      installed: [{ ...psr, version: '2.0.0' }],
    });
    expect(stalePackages(root)).toEqual(['psr/log']);
  });

  it('counts dev packages, and everything when vendor is missing', () => {
    const root = checkout({ lock: { packages: [psr], 'packages-dev': [saml] } });
    expect(stalePackages(root)).toEqual(['psr/log', 'onelogin/php-saml']);
  });

  it('is quiet when lock and vendor agree', () => {
    const root = checkout({ lock: { packages: [psr, saml] }, installed: [saml, psr] });
    expect(stalePackages(root)).toEqual([]);
  });
});

describe('the PHP packages, where an install died partway (sc-126590)', () => {
  it('names the package an install left out although vendor/autoload exists', () => {
    const root = checkout({ lock: { packages: [psr, saml] }, installed: [psr] });
    writeFileSync(join(root, 'services/api/vendor/autoload.php'), '');
    expect(stalePackages(root)).toEqual(['onelogin/php-saml']);
  });
});
