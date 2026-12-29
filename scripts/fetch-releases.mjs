// Generates public/data/windows-releases.json from Microsoft Learn, which sends no CORS headers.
import { writeFileSync } from 'node:fs';
import { parseReleasePage } from './lib/parse-releases.mjs';

const BASE = 'https://learn.microsoft.com/en-us/windows/release-health';
const PAGES = [
  { product: 'Windows 11', url: `${BASE}/windows11-release-information` },
  { product: 'Windows 10', url: `${BASE}/release-information` },
];

async function load({ product, url }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return parseReleasePage(await response.text(), product);
}

const versions = (await Promise.all(PAGES.map(load))).flat();
const catalog = { generatedAt: new Date().toISOString(), sources: PAGES.map((page) => page.url), versions };
writeFileSync(new URL('../public/data/windows-releases.json', import.meta.url), `${JSON.stringify(catalog)}\n`);
for (const { product, version, build, support, releases } of versions) {
  console.log(`${product} ${version} (${build}): ${releases.length} releases, latest .${releases[0].revision}, ${JSON.stringify(support)}`);
}
