// Generates public/data/apple-releases.json from Apple's public pages, which send no CORS headers. It knows no tenant.
// The last valid result is kept in .cache, which the workflow stores between runs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { get } from 'node:https';
import { refresh, SERVICE, SUPPORT } from './lib/update-apple.mjs';

/** Community lists of names. Only names that Apple uses as well are taken over for iPhones and iPads. */
const SOFA = 'https://sofafeed.macadmins.io/v2/';
const IPSW = 'https://api.ipsw.me/v4/devices';

const TIMEOUT_MS = 30_000;
const ATTEMPTS = 4;

const output = new URL('../public/data/apple-releases.json', import.meta.url);
const cacheDir = new URL('../.cache/', import.meta.url);
const cacheFile = new URL('apple-releases.json', cacheDir);
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Apple's servers answer with 403 now and then, so every kind of failure is tried again. */
async function withRetries(name, request) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      if (attempt === ATTEMPTS) throw new Error(`${name}: ${error.message}`, { cause: error });
      await wait(3000 * attempt);
    }
  }
}

const download = (url) =>
  withRetries(url, async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  });
const page = (id) => download(SUPPORT + id);

/** The certificate comes from Apple's own authority. It is trusted for this request only. */
const versionService = () => {
  const ca = readFileSync(new URL('lib/apple-root-ca.pem', import.meta.url));
  return withRetries(
    SERVICE,
    () =>
      new Promise((resolve, reject) => {
        const request = get(SERVICE, { ca, signal: AbortSignal.timeout(TIMEOUT_MS) }, (response) => {
          if (response.statusCode !== 200) {
            response.resume();
            reject(new Error(`HTTP ${response.statusCode}`));
            return;
          }
          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () => {
            try {
              resolve(JSON.parse(chunks.map(String).join('')));
            } catch (error) {
              reject(error);
            }
          });
        });
        request.on('error', reject);
      }),
  );
};

/** The community lists are optional. Without them, the last known names are used. */
async function communityLists(previous) {
  const [boards, sofa, ipsw] = await Promise.all([
    download(`${SOFA}macos_data_feed.json`).then((body) => JSON.parse(body).Devices ?? {}),
    download(`${SOFA}ios_data_feed.json`).then((body) => Object.fromEntries(Object.entries(JSON.parse(body).Devices).map(([id, { MarketingName }]) => [id, MarketingName]))),
    download(IPSW).then((body) => Object.fromEntries(JSON.parse(body).map(({ identifier, name }) => [identifier, name]))),
  ].map((list) => list.catch((error) => {
    console.log(`::warning::Names of Apple models: ${error.message}. The last known names are used.`);
    return {};
  })));
  return { boards, names: [sofa, ipsw, Object.fromEntries(Object.entries(previous?.models ?? {}).map(([id, { name }]) => [id, name]))] };
}

const catalog = await refresh({
  load: { service: versionService, page, lists: communityLists },
  cached: readJson(cacheFile),
  committed: readJson(output),
  write: (data) => writeFileSync(output, `${JSON.stringify(data)}\n`),
  now: new Date(),
  log: console.log,
}).catch((error) => {
  console.error(`Apple release data: ${error.message}`);
  process.exitCode = 1;
  return null;
});
if (catalog) {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(catalog));
}
