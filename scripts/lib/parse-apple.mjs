// Parses Apple's version service, security releases and model pages into a compact catalog.
// Throws when a source is incomplete or has changed, so a broken parse never replaces good data.
import { compareIdentifiers, isIdentifier, modelKey } from './apple-models.mjs';

export const CLASSES = ['mac', 'iphone', 'ipad'];
/** Security releases before 2018 are not read, so older versions stay out. */
const OLDEST = { mac: 10.13, iphone: 12, ipad: 12 };
/** Major versions of macOS that Apple counted as "10.x". */
const NAMED_MACOS = { 'High Sierra': 10.13, Mojave: 10.14, Catalina: 10.15 };

const text = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|\u00a0/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function isoDate(value) {
  const [, day, name, year] = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/.exec(value) ?? [];
  const month = MONTHS.indexOf(name?.toLowerCase()) + 1;
  return month > 0 ? `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}` : null;
}

/** Until Catalina, the second number of macOS named the major version. */
export const majorOf = (version) => Number(/^10\.\d+/.exec(version)?.[0] ?? version.split('.')[0]);

export function compareVersions(a, b) {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Rows of "Apple security releases": name, supported models and date. */
export function parseSecurityPage(html, minimum = 20) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1])));
  const releases = rows.flatMap(([name = '', availableFor = '', date = '']) => {
    const released = isoDate(date);
    return released ? [{ name: name.replace(/ ?This (?:update|advisory).*/i, ''), availableFor, date: released, cve: !/no published CVE/i.test(name) }] : [];
  });
  if (releases.length < minimum) throw new Error(`only ${releases.length} security releases`);
  return releases;
}

/** Pages for earlier years, which the first page links to. */
export const parseEarlierPages = (html) =>
  [...html.matchAll(/href="[^"]*\/(\d{6})"[^>]*>([^<]*)</g)].filter(([, , label]) => /security updates \(\d{4} to \d{4}\)/i.test(text(label))).map(([, id, label]) => ({ id, until: Number(/(\d{4})\)$/.exec(text(label))[1]) }));

/** Versions that Apple currently offers, with the devices that can install them. */
export function parseVersionService(json) {
  const versions = new Map();
  for (const set of [json.PublicAssetSets, json.AssetSets]) {
    for (const system of ['iOS', 'macOS']) {
      for (const { ProductVersion: version, PostingDate: date, SupportedDevices: devices } of set?.[system] ?? []) {
        if (!/^\d+(\.\d+)*$/.test(version ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !Array.isArray(devices)) throw new Error(`unexpected entry of the version service: ${version} ${date}`);
        for (const item of CLASSES) {
          const own = system === 'macOS' ? (item === 'mac' ? devices : []) : devices.filter((id) => item !== 'mac' && id.toLowerCase().startsWith(item));
          if (own.length === 0) continue;
          const key = `${item} ${version}`;
          const known = versions.get(key) ?? { item, version, date, devices: new Set() };
          if (date < known.date) known.date = date;
          for (const id of own) known.devices.add(id);
          versions.set(key, known);
        }
      }
    }
  }
  const result = [...versions.values()];
  for (const item of CLASSES) if (!result.some((entry) => entry.item === item)) throw new Error(`the version service contains no ${item}`);
  return result;
}

/** Pages "Identify your …" that the overview of Mac models links to. */
export const parseModelPages = (html) => [...new Map([...html.matchAll(/href="[^"]*\/en-us\/(\d{6})"[^>]*>([^<]*)</g)].filter(([, , label]) => /^Identify your (Mac|iMac)/.test(text(label))).map(([, id, label]) => [id, text(label)])).keys()];

/** Major version of "macOS Tahoe 26", "macOS 27 Golden Gate" or "macOS Catalina". */
const macOsMajor = (name, named) => {
  const number = /^\D*?(\d+(?:\.\d+)*)/.exec(name)?.[1];
  return number ? majorOf(number) : (Object.entries(named).find(([key]) => name.includes(key))?.[1] ?? null);
};

/** Names of the major versions of macOS as in "macOS Tahoe 26.2". */
export const macOsNames = (security) =>
  Object.fromEntries(security.flatMap(({ name }) => [...name.matchAll(/macOS ((?:[A-Z][a-z]+ )+)(\d+(?:\.\d+)*)/g)].map(([, system, version]) => [system.trim(), majorOf(version)])).filter(([, major]) => major >= OLDEST.mac));

/** Macs with their name, identifiers and newest compatible major version. */
export function parseMacModels(html, named) {
  const models = [];
  for (const part of html.replace(/<script[\s\S]*?<\/script>/g, '').split(/<h[23]\b[^>]*>/).slice(1)) {
    const [heading, ...rest] = part.split(/<\/h[23]>/);
    const body = text(part);
    // The page for the MacBook has the year as heading and the name in the first paragraph.
    const name = /Mac/.test(heading) ? text(heading) : text(/<p\b[^>]*>([\s\S]*?)<\/p>/.exec(rest.join(''))?.[1] ?? '');
    const identifiers = /Model Identifiers?:\s*((?:[A-Za-z]+\d+,\s?\d+[,; ]*(?:and |or )?)+)/.exec(body)?.[1].match(/[A-Za-z]+\d+,\s?\d+/g);
    const system = /Newest compatible operating system:\s*macOS ((?:[A-Z][a-z]+ |\d[\d.]* ?){1,3})/.exec(`${body.replace(/[*]/g, ' ')} `)?.[1];
    const max = system && macOsMajor(system, named);
    if (identifiers && max && /^(?:Mac|iMac)/.test(name)) models.push({ name, identifiers: identifiers.map((id) => id.replace(/\s/g, '')), max });
  }
  return models;
}

/** Official names of iPhones or iPads: the headings of "Identify your iPhone model" and "Identify your iPad model". */
export const parseModelNames = (html) =>
  [...html.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/g)].map((match) => text(match[1])).filter((name) => /^(?:iPhone|iPad)\b/.test(name));

/** Families whose members Apple counts together in "… and later". */
const FAMILIES = [/^iPad Pro (?:12\.9|13)-inch|^iPad Pro \((?:12\.9|13)-inch/, /^iPad Pro 11-inch|^iPad Pro \(11-inch/, /^iPad Pro/, /^iPad Air/, /^iPad mini/, /^iPad/, /^iPhone/];
const familyOf = (name) => FAMILIES.findIndex((pattern) => pattern.test(name));

/** Identifiers of the models in a text such as "iPhone 11 and later, iPad Pro (all models), and iPad mini 5th generation". */
export function devicesOf(availableFor, models) {
  const all = Object.entries(models).map(([id, { name }]) => ({ id, name, key: modelKey(name), family: familyOf(name) }));
  const devices = new Set();
  const unknown = [];
  const keyed = (name) => all.filter((model) => model.key === modelKey(name));
  const containing = (name) => all.filter((model) => modelKey(name).split(' ').every((word) => model.key.split(' ').includes(word)));
  const first = (list) => list.map(({ id }) => id).sort(compareIdentifiers)[0];
  let family = '';
  for (const part of availableFor.split(/,|;|\band (?!later)/).map((item) => item.trim()).filter(Boolean)) {
    if (/^iPod/.test(part)) continue;
    // "iPhone 6 and 6 Plus" names the family once.
    const named = /^(?:iPhone|iPad(?: Pro| Air| mini)?)/.exec(part)?.[0];
    if (named) family = named;
    const name = (named ? part : `${family} ${part}`).replace(/\(all models\)|\band later\b/g, '').trim();
    const exact = keyed(name);
    let found = exact;
    // "iPad (7th generation - A16)"
    const [, base, from, to] = /^(.*)\((.+) - (.+)\)$/.exec(name) ?? [];
    if (base) {
      const [start, end] = [from, to].map((end) => keyed(`${base} ${end}`));
      found = start.length > 0 && end.length > 0 ? all.filter(({ id, family: own }) => own === start[0].family && compareIdentifiers(id, first(start)) >= 0 && (compareIdentifiers(id, first(end)) <= 0 || end.some((model) => model.id === id))) : [];
    } else if (/\(all models\)/.test(part)) found = containing(name);
    else if (exact.length > 0 && /\band later\b/.test(part)) found = all.filter((model) => model.family === exact[0].family && compareIdentifiers(model.id, first(exact)) >= 0);
    // "iPad Pro 13-inch" stood for the only generation at that time.
    else if (exact.length === 0 && /\d+-inch/.test(name)) found = containing(name);
    if (found.length === 0) unknown.push(part);
    for (const { id } of found) devices.add(id);
  }
  return { devices: [...devices].sort(), unknown };
}

const NAMED = /(iOS|iPadOS|macOS)(?: [A-Z][a-z]+)* (\d+(?:\.\d+)*)/g;

/** Device classes and versions of a release. Security responses such as "(a)" are additions, not versions. */
export function versionsOf({ name, availableFor }) {
  if (!/^(?:iOS|iPadOS|macOS)\b/.test(name)) return [];
  const versions = [...name.matchAll(NAMED)].map(([, system, version]) => ({ item: { iOS: 'iphone', iPadOS: 'ipad', macOS: 'mac' }[system], version }));
  // Until version 12, iPads ran iOS.
  const old = versions.filter(({ item, version }) => item === 'iphone' && majorOf(version) < 13 && /\biPad\b/.test(availableFor)).map(({ version }) => ({ item: 'ipad', version }));
  return [...new Map([...versions, ...old].map((entry) => [`${entry.item} ${entry.version}`, entry])).values()].filter(({ item, version }) => majorOf(version) >= OLDEST[item]);
}

/** Identifiers of the Macs in "MacBook Pro (2021 and later) and iMac (2023)". Null stands for all Macs that support the major version. */
function macsOf(availableFor, models) {
  const parts = availableFor.split(/, (?:and )?| and (?!later)/);
  if (parts.length > 3) return null;
  const devices = new Set();
  for (const part of parts) {
    const [, name, year, later] = /^((?:Mac|iMac)[A-Za-z ]*?)(?: \((\d{4})( and later)?\))?$/.exec(part) ?? [];
    if (!name || /^macOS/.test(name)) return null;
    for (const [id, model] of Object.entries(models)) {
      const built = Number(/\b20\d\d\b/.exec(model.name)?.[0] ?? 9999);
      if (model.name.startsWith(`${name} (`) && (!year || built === Number(year) || (later && built > Number(year)))) devices.add(id);
    }
  }
  return devices.size > 0 ? [...devices].sort() : null;
}

/**
 * Names from community lists count only if Apple uses the same name. Macs are described by Apple's model pages. For a Mac
 * that is missing there, "boards" leads from Apple's version service to its name.
 */
export function buildModels({ macs, names, community, service, boards = {}, previous = null }) {
  const models = {};
  for (const { name, identifiers, max } of macs) for (const id of identifiers) if (max >= OLDEST.mac) models[id] = { name, max };
  for (const [board, { DeviceID: id, MarketingName: name }] of Object.entries(boards)) {
    const offered = service.filter(({ item, devices }) => item === 'mac' && devices.has(board)).map(({ version }) => majorOf(version));
    if (isIdentifier(id ?? '') && name && offered.length > 0 && !models[id]) models[id] = { name, max: Math.max(...offered) };
  }
  // Without the list of boards, the Macs that are known from it stay.
  for (const [id, model] of Object.entries(previous?.models ?? {})) if (!/^iP/.test(id)) models[id] ??= model;
  const official = new Map(names.map((name) => [modelKey(name), name]));
  const unnamed = [];
  for (const id of new Set(service.filter(({ item }) => item !== 'mac').flatMap(({ devices }) => [...devices]))) {
    const name = community.map((list) => official.get(modelKey(list[id] ?? ''))).find(Boolean);
    const max = Math.max(...service.filter(({ item, devices }) => item !== 'mac' && devices.has(id)).map(({ version }) => majorOf(version)));
    if (name) models[id] = { name, max };
    else unnamed.push(id);
  }
  return { models: Object.fromEntries(Object.entries(models).sort(([a], [b]) => (a < b ? -1 : 1))), unnamed };
}

/**
 * Combines the sources. Release dates come from the security releases, because the version service states a new date
 * whenever Apple posts an old version again. The version service decides which devices can install a version.
 */
export function buildCatalog({ security, service, models, generatedAt, sources }) {
  const warnings = new Set();
  const sets = [];
  const setOf = (devices) => {
    const key = devices.join();
    const index = sets.findIndex((set) => set.join() === key);
    return index >= 0 ? index : sets.push(devices) - 1;
  };
  const isKnown = (id) => Object.hasOwn(models, id);
  const classes = { mac: new Map(), iphone: new Map(), ipad: new Map() };
  /** A version that Apple released for further models later has several entries. */
  const covered = (entries) => (entries.some(({ devices }) => devices === null) ? null : new Set(entries.flatMap(({ devices }) => devices)));
  for (const release of [...security].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    for (const { item, version } of versionsOf(release)) {
      const entries = classes[item].get(version) ?? [];
      let devices;
      if (item === 'mac') devices = macsOf(release.availableFor, models);
      else {
        const found = devicesOf(release.availableFor, models);
        devices = found.devices.filter((id) => id.toLowerCase().startsWith(item));
        if (found.unknown.length > 0 && majorOf(version) > 12) warnings.add(`${release.name}: unknown models ${found.unknown.join(', ')}`);
      }
      const known = covered(entries);
      const added = known === null ? [] : devices?.filter((id) => !known.has(id));
      if (entries.length === 0 || added === undefined || added.length > 0) {
        classes[item].set(version, [...entries, { version, date: release.date, cve: release.cve ? release.date : null, devices: added ?? devices }]);
      } else if (release.cve && release.date > (entries[0].cve ?? '')) entries[0].cve = release.date;
    }
  }
  // Until Catalina, macOS also received security updates without a new version number.
  for (const [name, major] of Object.entries(NAMED_MACOS)) {
    const last = [...classes.mac.values()].flat().filter(({ version }) => majorOf(version) === major).sort((a, b) => compareVersions(b.version, a.version))[0];
    const updated = security.filter((release) => release.cve && new RegExp(`Security Update \\S+ ${name}`).test(release.name)).map(({ date }) => date).sort().at(-1);
    if (last && updated && updated > (last.cve ?? '')) last.cve = updated;
  }

  for (const { item, version, date, devices } of service) {
    const own = item === 'mac' ? null : [...devices].filter(isKnown).sort();
    const entries = classes[item].get(version);
    if (!entries) {
      warnings.add(`${item} ${version} is not among the security releases`);
      classes[item].set(version, [{ version, date, cve: null, devices: own }]);
    } else if (own) {
      const known = covered(entries);
      const missing = own.filter((id) => !known.has(id));
      if (missing.length > 0) warnings.add(`${item} ${version}: only the version service lists ${missing.join(', ')}`);
      // "… and later" also covers models that appeared with a newer version, so that the version service is more precise.
      for (const entry of entries) entry.devices = entry.devices.filter((id) => own.includes(id));
      entries.at(-1).devices = [...entries.at(-1).devices, ...missing].sort();
    }
  }
  const releases = Object.fromEntries(
    CLASSES.map((item) => [
      item,
      [...classes[item].values()].flat().filter(({ devices }) => devices?.length !== 0).sort((a, b) => compareVersions(b.version, a.version) || (a.date < b.date ? -1 : 1)).map(({ version, date, cve, devices }) => ({ version, date, cve, ...(devices ? { devices: setOf(devices) } : {}) })),
    ]),
  );
  const systemNames = Object.fromEntries(Object.entries(macOsNames(security)).map(([name, major]) => [major, name]));
  for (const item of CLASSES) {
    const newest = [...classes[item].keys()].sort(compareVersions).at(-1);
    if (!service.some((entry) => entry.item === item && entry.version === newest)) warnings.add(`${item} ${newest} is the newest security release, but not offered by the version service`);
  }
  return { catalog: { generatedAt, sources, systemNames, releases, sets, models }, warnings: [...warnings] };
}

/** Rejects incomplete and implausible data. Without this check, a missing page would look like an end of support. */
export function validateCatalog(catalog, previous, service, minimum = { models: 200, releases: { mac: 120, iphone: 120, ipad: 100 } }) {
  const count = Object.keys(catalog.models).length;
  if (count < minimum.models) throw new Error(`only ${count} models`);
  if (previous && count < 0.95 * Object.keys(previous.models).length) throw new Error(`${count} models, previously ${Object.keys(previous.models).length}`);
  for (const item of CLASSES) {
    const releases = catalog.releases[item];
    if (releases.length < minimum.releases[item]) throw new Error(`only ${releases.length} versions for ${item}`);
    if (previous && releases.length < 0.95 * previous.releases[item].length) throw new Error(`${releases.length} versions for ${item}, previously ${previous.releases[item].length}`);
    const newest = releases[0];
    if (previous && compareVersions(newest.version, previous.releases[item][0].version) < 0) throw new Error(`newest version for ${item} is ${newest.version}, previously ${previous.releases[item][0].version}`);
    for (const { version, date, cve } of releases) {
      if (!/^\d+(\.\d+)*$/.test(version) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (cve ?? '') > catalog.generatedAt || date > catalog.generatedAt) throw new Error(`implausible version ${item} ${version} ${date}`);
    }
    if (service) {
      const offered = service.filter((entry) => entry.item === item).map(({ version }) => version).sort(compareVersions).at(-1);
      // A version that Apple withdrew or announced a few hours early explains one difference, but not an older major version.
      if (majorOf(offered) !== majorOf(newest.version)) throw new Error(`newest version for ${item}: ${newest.version} and ${offered}`);
    }
  }
}
