// Runs the independent fast checks at the same time and prints the output of failures.
import { spawn } from 'node:child_process';

const checks = {
  lint: 'npx eslint . --max-warnings 0',
  types: 'npx tsc --noEmit',
  unit: 'npx vitest run --reporter=dot',
};

const run = ([name, command]) =>
  new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, { shell: true });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => {
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
      if (code !== 0) console.log(output);
      resolve(code === 0);
    });
  });

const results = await Promise.all(Object.entries(checks).map(run));
process.exit(results.every(Boolean) ? 0 : 1);
