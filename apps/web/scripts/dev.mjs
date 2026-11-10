// Normalize dev-server flags used by editors and preview runners to Next.js CLI.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const input = process.argv.slice(2);
let host = process.env.HOST || '0.0.0.0';
let port = process.env.PORT || '3000';
const extra = [];
for (let i = 0; i < input.length; i++) {
  if (['--host', '--hostname', '-H'].includes(input[i])) host = input[++i] || host;
  else if (['--port', '-p'].includes(input[i])) port = input[++i] || port;
  else if (input[i] !== '--strictPort') extra.push(input[i]);
}
const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', host, '--port', port, ...extra], {stdio: 'inherit', env: process.env});
child.on('exit', code => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
