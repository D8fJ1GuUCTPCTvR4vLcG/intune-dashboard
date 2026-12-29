// Generates public/data/lenovo-bios.json for all machine types that Lenovo publishes. It knows no tenant.
// Downloads and the last valid result are kept in .cache, which the workflow stores between runs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { buildCatalog, parseMainCatalog, parseModelCatalog, parseModelList, parseOldCatalog, parsePackage, severityShare, validateCatalog } from './lib/parse-lenovo.mjs';

const HOST = 'https://download.lenovo.com';
const MAIN = `${HOST}/cdrt/td/catalogv2.xml`;
const OLD_LIST = `${HOST}/cdrt/td/catalog.xml`;
const MODEL_LIST = `${HOST}/bsco/public/allModels.json`;
const SYSTEMS = ['win11', 'win10'];

const CONCURRENCY = 8;
const TIMEOUT_MS = 20_000;
const ATTEMPTS = 3;
const FRESH_MS = 20 * 3_600_000;
const DEADLINE_MS = 20 * 60_000;
/** An outage must not cost thousands of failing requests. */
const MAX_FAILURES_IN_A_ROW = 20;
const MAX_FAILED_SHARE = 0.02;
const ALWAYS_TOLERATED = 5;

const output = new URL('../public/data/lenovo-bios.json', import.meta.url);
const cacheDir = new URL('../.cache/', import.meta.url);
const cacheFile = new URL('lenovo-bios.json', cacheDir);
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const write = (catalog) => writeFileSync(output, `${JSON.stringify(catalog)}\n`);

// Also a file of an older format counts as empty.
const stored = readJson(cacheFile);
const cache = stored?.format === 1 ? stored : { format: 1, lists: {}, catalogs: {}, packages: {}, result: null };
const committed = existsSync(output) ? readJson(output) : null;
const previous = [cache.result, committed].filter(Boolean).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))[0] ?? null;

const started = Date.now();
let requests = 0;
let failuresInARow = 0;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Returns the text and its date. The text is null if the file does not exist and undefined if it is unchanged. */
async function download(url, since) {
  for (let attempt = 1; ; attempt += 1) {
    if (Date.now() - started > DEADLINE_MS) throw new Error('time limit reached');
    if (failuresInARow >= MAX_FAILURES_IN_A_ROW) throw new Error('Lenovo is not reachable');
    requests += 1;
    let problem;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: since ? { 'If-Modified-Since': since } : {} });
      const text = await response.text();
      if (response.ok || response.status === 304 || response.status === 404) {
        failuresInARow = 0;
        return { text: response.ok ? text : response.status === 404 ? null : undefined, modified: response.headers.get('Last-Modified') };
      }
      problem = `HTTP ${response.status}`;
    } catch (error) {
      problem = error.name;
    }
    failuresInARow += 1;
    if (attempt === ATTEMPTS) throw new Error(`${url}: ${problem}`);
    await wait(2000 * attempt);
  }
}

/** Runs all jobs with limited concurrency and returns the number of failed ones. */
async function runAll(items, job) {
  const queue = [...items];
  let failed = 0;
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      try {
        await job(item);
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (failed > Math.max(ALWAYS_TOLERATED, MAX_FAILED_SHARE * items.length)) throw new Error(`${failed} of ${items.length} downloads failed`);
  return failed;
}

/** Lists of further machine types are optional. */
async function furtherTypes(key, url, parse) {
  try {
    const types = parse((await download(url)).text ?? '');
    if (types.length === 0) throw new Error('empty list');
    cache.lists[key] = types;
  } catch (error) {
    console.log(`::warning::${url} could not be used (${error.message}). The last known list is used.`);
  }
  return cache.lists[key] ?? [];
}

async function update() {
  const { text: mainXml } = await download(MAIN);
  if (!mainXml) throw new Error('main catalog not found');
  const models = parseMainCatalog(mainXml);
  const further = [...(await furtherTypes('models', MODEL_LIST, parseModelList)), ...(await furtherTypes('old', OLD_LIST, parseOldCatalog))];
  const types = [...new Set([...models.flatMap((model) => model.types), ...further.map(([type]) => type)])];

  // A failed download keeps the last known content of the same file.
  const names = types.flatMap((type) => SYSTEMS.map((system) => `${type}_${system}`));
  const due = names.filter((name) => !(Date.now() - cache.catalogs[name]?.checked < FRESH_MS));
  const failedCatalogs = await runAll(due, async (name) => {
    const known = cache.catalogs[name];
    const { text, modified } = await download(`${HOST}/catalog/${name}.xml`, known?.modified);
    const packages = text === undefined ? known.packages : text === null ? [] : parseModelCatalog(text);
    cache.catalogs[name] = { checked: Date.now(), modified: text === undefined ? known.modified : modified, packages };
  });
  cache.catalogs = Object.fromEntries(names.filter((name) => cache.catalogs[name]).map((name) => [name, cache.catalogs[name]]));

  const wanted = new Map(Object.values(cache.catalogs).flatMap(({ packages }) => packages.map(({ url, checksum }) => [url, checksum])));
  const changed = [...wanted].filter(([url, checksum]) => !checksum || cache.packages[url]?.checksum !== checksum);
  const failedPackages = await runAll(changed, async ([url, checksum]) => {
    const { text } = await download(url);
    cache.packages[url] = { checksum, releases: text ? parsePackage(text) : [] };
  });
  cache.packages = Object.fromEntries([...wanted.keys()].filter((url) => cache.packages[url]).map((url) => [url, cache.packages[url]]));

  const packagesOf = (type) => {
    const urls = new Set(SYSTEMS.flatMap((system) => cache.catalogs[`${type}_${system}`]?.packages.map(({ url }) => url) ?? []));
    return [...urls].flatMap((url) => cache.packages[url]?.releases ?? []);
  };
  const catalog = buildCatalog({ models, further, packagesOf, generatedAt: new Date().toISOString(), sources: [MAIN, `${HOST}/catalog/`, MODEL_LIST] });
  validateCatalog(catalog, previous);
  cache.result = catalog;
  write(catalog);
  console.log(
    `${Object.keys(catalog.types).length} machine types, ${catalog.releases.length} BIOS versions, severity for ${(severityShare(catalog) * 100).toFixed(1)} % of the machine types. ` +
      `${requests} requests in ${Math.round((Date.now() - started) / 1000)} s, ${changed.length} new packages, ${failedCatalogs + failedPackages} failed downloads.`,
  );
}

if (previous && previous !== committed) write(previous);
if (cache.result && Date.now() - Date.parse(cache.result.generatedAt) < FRESH_MS) {
  console.log(`The data of ${cache.result.generatedAt} is still fresh.`);
} else {
  try {
    await update();
  } catch (error) {
    console.error(`Lenovo BIOS data: ${error.message}`);
    process.exitCode = 1;
  } finally {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cacheFile, JSON.stringify(cache));
  }
}
