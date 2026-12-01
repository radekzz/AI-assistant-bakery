#!/usr/bin/env node
/**
 * One command for local development (`npm run start`), requires .env.local:
 *   1. starts Docker Desktop if it is not running (macOS only) and waits up to 3 minutes,
 *   2. starts local Supabase unless `supabase status` reports it running,
 *   3. runs scripts/dev-all.mjs (Next.js + Inngest; Ctrl+C stops both, Supabase keeps running,
 *      stop it with `npm run db:stop`).
 * Notes: the docker CLI may be missing from PATH in minimal shells, so Docker Desktop's install
 * locations are tried and the found directory is appended to PATH for the Supabase CLI.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

const log = (message) => console.log(`[start] ${message}`);
const fail = (message) => {
  console.error(`[start] ${message}`);
  process.exit(1);
};
const quiet = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;

const docker =
  [
    'docker',
    '/usr/local/bin/docker',
    join(homedir(), '.docker/bin/docker'),
    '/Applications/Docker.app/Contents/Resources/bin/docker',
  ].find((candidate) => !spawnSync(candidate, ['--version'], { stdio: 'ignore' }).error) ?? null;
if (docker && docker !== 'docker') process.env.PATH = `${process.env.PATH}${delimiter}${dirname(docker)}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (!existsSync('.env.local')) {
  fail('Chybí .env.local. Zkopírujte .env.example do .env.local, doplňte hodnoty a spusťte `npm run setup:admin` (viz README).');
}

if (!docker) fail('Příkaz `docker` nebyl nalezen. Nainstalujte Docker Desktop (https://www.docker.com/products/docker-desktop/).');
if (!quiet(docker, ['info'])) {
  if (platform() !== 'darwin') fail('Docker neběží. Spusťte ho a zkuste to znovu.');
  log('Spouštím Docker Desktop…');
  if (!quiet('open', ['-a', 'Docker'])) fail('Docker Desktop se nepodařilo spustit. Je nainstalovaný?');
  const deadline = Date.now() + 180_000;
  while (!quiet(docker, ['info'])) {
    if (Date.now() > deadline) fail('Docker se nespustil do 3 minut.');
    await sleep(2000);
  }
  log('Docker běží.');
}

if (quiet('npx', ['supabase', 'status'])) {
  log('Supabase už běží.');
} else {
  log('Spouštím Supabase…');
  const result = spawnSync('npm', ['run', 'db:start'], { stdio: 'inherit' });
  if (result.status !== 0) fail(`Supabase se nepodařilo spustit${result.error ? `: ${result.error.message}` : ' (viz výpis výše)'}.`);
}

log('Spouštím aplikaci na http://localhost:3000 (Ctrl+C ukončí servery, databázi zastavíte `npm run db:stop`).');
const child = spawn('node', ['scripts/dev-all.mjs'], { stdio: 'inherit' });
const forward = (signal) => child.kill(signal);
process.on('SIGINT', forward);
process.on('SIGTERM', forward);
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
