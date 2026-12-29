// Builds the production bundle twice (with and without a client ID) and serves it like GitHub Pages:
// static files below the base path and real 404 responses instead of a fallback page.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const BASE = '/windows-dashboard/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

const sites = [
  { dir: 'dist-e2e', port: 4173, clientId: '11111111-1111-4111-8111-111111111111' },
  { dir: 'dist-e2e-noid', port: 4174, clientId: '' },
];

for (const { dir, clientId } of sites) {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dir, '--logLevel', 'warn'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_ENTRA_CLIENT_ID: clientId },
  });
}

for (const { dir, port } of sites) {
  const handler = async (request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = path.startsWith(BASE) ? normalize(path.slice(BASE.length) || 'index.html') : '';
    try {
      if (!file || file.startsWith('..')) throw new Error('outside the site');
      const body = await readFile(join(dir, file));
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    }
  };
  // Browsers resolve "localhost" to either address and do not always fall back to the other one.
  for (const host of ['127.0.0.1', '::1']) createServer(handler).listen(port, host);
}
