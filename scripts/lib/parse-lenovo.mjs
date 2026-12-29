// Parses Lenovo's public catalogs and combines them into the static BIOS data of the app.
import { compareBios, parseBiosId, parseBiosLevel } from './bios-id.mjs';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ENTITIES[name]).trim();
const attribute = (tag, name) => decode(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '');
const element = (xml, name) => decode(new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '');
const validDate = (text) => (/^20\d{2}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : null);

const MACHINE_TYPE = /^(?:\d[0-9A-Z]{3}|F0[0-9A-Z]{2})$/;

/** "ThinkPad L480 Type 20LS 20LT" becomes "ThinkPad L480". */
const modelName = (text) => text.replace(/(?:\s+Types?)?(?:\s+\d(?=[0-9A-Z]*[A-Z])[0-9A-Z]{3})+$/i, '').trim();

/** Main catalog: machine types and the BIOS of each model. */
export function parseMainCatalog(xml) {
  const models = [...xml.matchAll(/<Model\s([^>]*)>([\s\S]*?)<\/Model>/g)].map(([, tag, body]) => ({
    name: modelName(attribute(` ${tag}`, 'name')),
    types: [...body.matchAll(/<Type>([^<]*)<\/Type>/g)].map(([, type]) => type.trim().toUpperCase()).filter((type) => MACHINE_TYPE.test(type)),
    bios: [...body.matchAll(/<BIOS\s([^>]*)>/g)]
      .map(([, bios]) => ({ version: attribute(` ${bios}`, 'version'), family: attribute(` ${bios}`, 'image').toUpperCase(), date: validDate(attribute(` ${bios}`, 'date')) }))
      .filter((bios) => bios.version !== ''),
  }));
  if (models.length === 0) throw new Error('main catalog: no models found');
  return models;
}

/** Earlier main catalog. It only serves as a list of further machine types. */
export const parseOldCatalog = (xml) =>
  [...xml.matchAll(/<Product\s[^>]*>([\s\S]*?)<\/Product>/g)].flatMap(([, body]) =>
    [...body.matchAll(/<Type>([^<]*)<\/Type>/g)].map(([, type]) => [type.trim().toUpperCase(), modelName(element(body, 'Version'))]).filter(([type]) => MACHINE_TYPE.test(type)),
  );

/** Model list of Lenovo's BIOS simulator: "IdeaPad 1 14ADA7 (82R0)". */
export const parseModelList = (json) =>
  JSON.parse(json.replace(/^\uFEFF/, '')).flatMap(({ name }) =>
    [...String(name).matchAll(/\(([^)]*)\)/g)]
      .flatMap(([, list]) => list.toUpperCase().split(/[^0-9A-Z]+/))
      .filter((type) => MACHINE_TYPE.test(type))
      .map((type) => [type, String(name).split('(')[0].trim()]),
  );

const HOST = 'https://download.lenovo.com/';

/** BIOS packages of one machine type: address and checksum, which changes with the content. */
export function parseModelCatalog(xml) {
  if (!/<packages[\s>]/.test(xml)) throw new Error('model catalog: unexpected content');
  return [...xml.matchAll(/<package>([\s\S]*?)<\/package>/g)]
    .filter(([, body]) => element(body, 'category') === 'BIOS UEFI')
    .map(([, body]) => ({ url: element(body, 'location'), checksum: decode(/<checksum[^>]*>([^<]*)</.exec(body)?.[1] ?? '') }))
    .filter(({ url }) => url.startsWith(HOST));
}

/** BIOS releases of one package. A package can serve two families, for example "1.40/1.38". */
export function parsePackage(xml) {
  const tag = /<Package\s[^>]*>/.exec(xml)?.[0];
  if (!tag) throw new Error('package: unexpected content');
  const name = attribute(tag, 'name');
  const version = attribute(tag, 'version');
  const severity = Number(/<Severity\s+type="([123])"/.exec(xml)?.[1] ?? 0) || null;
  const common = { date: validDate(element(xml, 'ReleaseDate')), severity };
  const detect = /<DetectInstall>([\s\S]*?)<\/DetectInstall>/.exec(xml)?.[1] ?? '';
  const levels = [...detect.matchAll(/<Level>([^<]*)<\/Level>/g)].map(([, level]) => parseBiosLevel(level)).filter(Boolean);
  const numbers = version.split('/').map(leadingNumber);
  if (levels.length > 0) {
    // Two versions of one family in the same package are separate branches, which cannot be compared.
    const unique = levels.filter((level, index) => levels.findIndex(({ family }) => family === level.family) === index);
    const branched = (family) => levels.some((level) => level.family === family && level.code !== unique.find((item) => item.family === family).code);
    return unique.map((level, index) => ({ ...level, number: numbers.length === unique.length ? numbers[index] : null, ...common })).filter(({ family }) => !branched(family));
  }
  // Recent ThinkPads are detected by firmware resource instead of BIOS level: "FWU_N4DUJ" is family N4DE.
  const family = /^(?:BIOS|FWU|SYSFW)_([NR][0-9A-Z]{2})UJ(?!.*_ECP?$)/.exec(name)?.[1];
  if (!family || !numbers[0] || detect.includes('_EmbeddedControllerVersion')) return [];
  return [{ id: null, family: `${family}E`, code: null, number: numbers[0], ...common }];
}

/** "1.58" and the BIOS part of "1.49.1.16", whose rest is the embedded controller. */
const leadingNumber = (text) => /^(\d+\.\d{2})(?:$|\.)/.exec(text)?.[1] ?? null;

/** BIOS releases of one main catalog entry. The packages tell which of two numbers belongs to another family. */
export function parseMainVersion({ version, family, date }, packages) {
  const release = (id, number) => ({ id: id?.id ?? null, family: id?.family ?? family, code: id?.code ?? null, number, date, severity: null });
  const pairs = [...version.matchAll(/([0-9A-Z]{8})\((\d+\.\d{2})\)/g)];
  if (pairs.length > 0) return pairs.map(([, id, number]) => release(parseBiosId(id), number));
  const embedded = /\(([0-9A-Z]{8})\b/.exec(version)?.[1];
  const id = parseBiosId(embedded ?? version.split('_')[0]);
  if (id && !embedded) return [release(id, null)];
  if (version.startsWith('(none)') || !family) return [];
  const numbers = version
    .replace(/^BIOS/, '')
    .split(/_|-|EC/)
    .map(leadingNumber)
    .filter(Boolean);
  const own = numbers.find((number) => !packages.some((item) => item.family !== family && item.number === number));
  return own ? [release(id, own)] : [];
}

/** Newest release of each family. Severity is only taken from packages of exactly this version. */
export function newestReleases(main, packages) {
  const families = new Map();
  for (const release of [...main, ...packages]) families.set(release.family, [...(families.get(release.family) ?? []), release]);
  return [...families.values()].map((releases) => {
    const newest = releases.reduce((best, item) => ((compareBios(item, best) ?? 0) > 0 ? item : best));
    const same = releases.filter((item) => compareBios(item, newest) === 0);
    const severities = new Set(same.map((item) => item.severity).filter(Boolean));
    return {
      ...newest,
      id: newest.id ?? same.find((item) => item.id)?.id ?? null,
      code: newest.code ?? same.find((item) => item.code)?.code ?? null,
      number: newest.number ?? same.find((item) => item.number)?.number ?? null,
      date: newest.date ?? same.find((item) => item.date)?.date ?? null,
      severity: severities.size === 1 ? [...severities][0] : null,
    };
  });
}

/**
 * Combines all sources. `further` lists [type, model] pairs of machine types outside the main catalog,
 * `packagesOf` returns the parsed packages of a machine type.
 */
export function buildCatalog({ models, further, packagesOf, generatedAt, sources }) {
  const releases = [];
  const indexes = new Map();
  const types = {};
  const add = (type, name, found) => {
    if (found.length === 0) return;
    const bios = found.map((release) => {
      const key = JSON.stringify(release);
      if (!indexes.has(key)) indexes.set(key, releases.push(release) - 1);
      return indexes.get(key);
    });
    types[type] = { model: name, bios: bios.sort((a, b) => a - b) };
  };
  const byType = new Map();
  for (const model of models) for (const type of model.types) byType.set(type, [...(byType.get(type) ?? []), model]);
  for (const [type, own] of byType) {
    const packages = packagesOf(type);
    const main = own.flatMap((model) => model.bios).flatMap((bios) => parseMainVersion(bios, packages));
    add(type, own[0].name, newestReleases(main, packages));
  }
  for (const [type, name] of further) if (!byType.has(type) && !types[type]) add(type, name, newestReleases([], packagesOf(type)));
  return { generatedAt, sources, releases, types };
}

/** Throws if the data looks incomplete compared with the previous data. */
export function validateCatalog(catalog, previous, minimum = { types: 1300, releases: 250, severity: 0.6 }) {
  const types = Object.values(catalog.types);
  const count = types.length;
  if (count < minimum.types) throw new Error(`only ${count} machine types`);
  if (catalog.releases.length < minimum.releases) throw new Error(`only ${catalog.releases.length} BIOS versions`);
  if (previous && count < 0.95 * Object.keys(previous.types).length) throw new Error(`${count} machine types, previously ${Object.keys(previous.types).length}`);
  const share = severityShare(catalog);
  if (share < minimum.severity) throw new Error(`severity known for only ${Math.round(share * 100)} % of the machine types`);
  for (const { family, code, number, date } of catalog.releases) {
    if (!/^[0-9A-Z]{4}$/.test(family) || !(code ?? number) || (date && Date.parse(date) > Date.parse(catalog.generatedAt) + 7 * 86_400_000)) {
      throw new Error(`implausible BIOS version ${family} ${code ?? number ?? ''} ${date ?? ''}`);
    }
  }
}

/** Share of machine types whose newest BIOS has a severity. */
export function severityShare({ releases, types }) {
  const all = Object.values(types);
  const known = all.filter(({ bios }) => bios.map((index) => releases[index]).reduce((a, b) => ((b.date ?? '') > (a.date ?? '') ? b : a)).severity);
  return all.length === 0 ? 0 : known.length / all.length;
}
