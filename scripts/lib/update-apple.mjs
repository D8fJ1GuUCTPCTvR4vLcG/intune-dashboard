// Loads Apple's sources and combines them. Network and files are passed in, so that tests can replace them.
import { majorOf } from './apple-models.mjs';
import { buildCatalog, buildModels, CLASSES, macOsNames, parseEarlierPages, parseMacModels, parseModelNames, parseModelPages, parseSecurityPage, parseVersionService, validateCatalog } from './parse-apple.mjs';

export const SERVICE = 'https://gdmf.apple.com/v2/pmv';
export const SUPPORT = 'https://support.apple.com/en-us/';
/** "Apple security releases" */
const SECURITY = '100100';
/** Overview that links to the model pages of all Macs. */
const MACS = '102767';
/** "Identify your iPhone model" and "Identify your iPad model" */
const NAMES = ['108044', '108043'];
const FIRST_YEAR = 2018;

async function build(load, previous, now, minimum) {
  const [json, current, overview, ...names] = await Promise.all([load.service(), load.page(SECURITY), load.page(MACS), ...NAMES.map(load.page)]);
  const service = parseVersionService(json);
  const earlier = parseEarlierPages(current).filter(({ until }) => until >= FIRST_YEAR);
  const modelPages = parseModelPages(overview);
  if (earlier.length < minimum.earlier) throw new Error(`only ${earlier.length} pages for earlier years`);
  if (modelPages.length < minimum.modelPages) throw new Error(`only ${modelPages.length} pages with Mac models`);
  const security = [current, ...(await Promise.all(earlier.map(({ id }) => load.page(id))))].flatMap((html) => parseSecurityPage(html, minimum.rows));
  const named = macOsNames(security);
  const macs = (await Promise.all(modelPages.map(load.page))).flatMap((html) => parseMacModels(html, named));
  if (macs.length < minimum.macs) throw new Error(`only ${macs.length} Mac models`);
  const community = await load.lists(previous);
  const { models, unnamed } = buildModels({ macs, names: names.flatMap(parseModelNames), community: community.names, service, boards: community.boards, previous });
  const { catalog, warnings } = buildCatalog({ security, service, models, generatedAt: now.toISOString(), sources: [SERVICE, SUPPORT + SECURITY, SUPPORT + MACS] });
  validateCatalog(catalog, previous, service, minimum);
  return { catalog, warnings: [...warnings, ...(unnamed.length > 0 ? [`no official name for ${unnamed.join(', ')}`] : [])] };
}

const MINIMUM = { earlier: 3, modelPages: 6, macs: 80, rows: 20, models: 200, releases: { mac: 120, iphone: 120, ipad: 100 } };

/** Writes the new data, or the last valid data before it reports the failure. */
export async function refresh({ load, cached, committed, write, now, log, minimum = MINIMUM }) {
  const previous = [cached, committed].filter((data) => data?.releases && data.models).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))[0] ?? null;
  try {
    const { catalog, warnings } = await build(load, previous, now, minimum);
    write(catalog);
    for (const warning of warnings) log(`::warning::Apple release data: ${warning}`);
    for (const item of CLASSES) {
      const newest = [...new Map([...catalog.releases[item]].reverse().map((release) => [majorOf(release.version), `${release.version} (${release.date})`])).values()].reverse();
      log(`${item}: ${catalog.releases[item].length} versions, ${newest.slice(0, 6).join(', ')}`);
    }
    log(`${Object.keys(catalog.models).length} models`);
    return catalog;
  } catch (error) {
    // The cache can be newer than the committed file.
    if (previous && previous !== committed) write(previous);
    throw error;
  }
}
