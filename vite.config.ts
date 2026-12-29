import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { CONTENT_SECURITY_POLICY } from './scripts/lib/csp.mjs';

const version = readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim();

/** GitHub Pages cannot send headers, so the policy ships as a meta tag in the production build. */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base: '/windows-dashboard/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [contentSecurityPolicy()],
  build: { target: 'es2023', sourcemap: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 600 },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
