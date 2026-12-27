import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { envValue, stackEnvText, stackPsql } from '../../qa-env.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const project = envValue(stackEnvText(root), 'COMPOSE_PROJECT_NAME');

if (!/^soirely-qa(?:[2-8])?$/.test(project)) {
  throw new Error('Run this fixture from your local QA checkout with its generated .env.');
}

const seed = readFileSync(new URL('./seed.sql', import.meta.url), 'utf8');
const result = spawnSync('docker', [...stackPsql(root), '-X', '-v', 'ON_ERROR_STOP=1'], {
  cwd: root,
  env: { ...process.env, COMPOSE_PROJECT_NAME: project },
  input: seed,
  stdio: ['pipe', 'inherit', 'inherit'],
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
