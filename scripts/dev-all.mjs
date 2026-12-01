#!/usr/bin/env node
/**
 * Runs `npm run dev` (Next.js) and `npm run dev:inngest` (Inngest Dev Server) together,
 * prefixing each output line with the process name. Ctrl+C, or either process exiting, stops both.
 * Usage: node scripts/dev-all.mjs
 */
import { spawn } from 'node:child_process';

const processes = [
  ['next', ['npm', 'run', 'dev']],
  ['inngest', ['npm', 'run', 'dev:inngest']],
].map(([name, [command, ...args]]) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split('\n')
      .filter(Boolean)
      .map((line) => `[${name}] ${line}`)
      .join('\n') + '\n';
  child.stdout.on('data', (c) => process.stdout.write(prefix(c)));
  child.stderr.on('data', (c) => process.stderr.write(prefix(c)));
  child.on('exit', (code) => {
    console.log(`[${name}] exited with ${code}`);
    shutdown();
  });
  return child;
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const child of processes) child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
