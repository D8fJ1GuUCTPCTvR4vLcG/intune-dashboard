import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { isIdentifier, majorOf, modelKey } from '../../scripts/lib/apple-models.mjs';
import { compareVersions, devicesOf, parseMacModels, parseSecurityPage, parseVersionService, validateCatalog, versionsOf } from '../../scripts/lib/parse-apple.mjs';
import { refresh, type Minimum } from '../../scripts/lib/update-apple.mjs';
import type { AppleCatalog } from '../../src/domain/appleVersions';

/** Minimal pages in the format of Apple, with invented versions and dates. */
type Row = [name: string, availableFor: string, date: string];
const table = (rows: Row[]) =>
  `<table><tr><th>Name and information link</th><th>Available for</th><th>Release date</th></tr>${rows.map(([name, devices, date]) => `<tr><td><p><a href="https://support.apple.com/en-us/1">${name}</a></p></td><td><p>${devices}</p></td><td><p>${date}</p></td></tr>`).join('')}</table>`;
const NO_CVE = '<br>This update has no published CVE entries.';
const CURRENT: Row[] = [
  ['iPadOS 26.2', 'iPad 8th generation', '20 Dec 2026'],
  ['iOS 27.1 and iPadOS 27.1', 'iPhone 11 and later, iPad (9th generation - A16)', '14 Dec 2026'],
  ['macOS Golden&nbsp;Gate 27.1', 'macOS Golden Gate', '14 Dec 2026'],
  ['Safari 27.1', 'macOS Tahoe', '14 Dec 2026'],
  ['Background Security Improvements for iOS, iPadOS, and macOS', 'iOS 27.0', '1 Dec 2026'],
  ['iOS 26.1 and iPadOS 26.1', 'iPhone 11 and later, iPad 8th generation and later', '1 Oct 2026'],
  [`macOS Tahoe 26.1${NO_CVE}`, 'macOS Tahoe', '1 Oct 2026'],
  ['macOS Golden Gate 27', 'Mac mini (2024 and later), and MacBook Neo (2026)', '14 Sep 2026'],
  ['iOS 27 and iPadOS 27', 'iPhone 11 and later, iPad 9th generation and later', '14 Sep 2026'],
  ['macOS Tahoe 26', 'Mac mini (2018 and later), Mac Studio (2022 and later), iMac (2019 and later), Mac Pro (2019 and later)', '15 Sep 2025'],
  ['iOS 26 and iPadOS 26', 'iPhone 11 and later, iPad 8th generation and later', '15 Sep 2025'],
];
const EARLIER: Row[] = [
  ['macOS Big Sur 11.1, Security Update 2020-001 Catalina', 'macOS Catalina 10.15.7, macOS Big Sur 11.0', '14 Dec 2020'],
  ['macOS Catalina 10.15.7', 'macOS Catalina', '24 Sep 2020'],
  [`iOS 13.4.1${NO_CVE}`, 'iPhone SE (2nd generation)', '23 Apr 2020'],
  [`iOS 13.4.1 and iPadOS 13.4.1${NO_CVE}`, 'iPhone 11 and later, and iPad 8th generation', '7 Apr 2020'],
  ['iOS 12.5', 'iPhone 11, iPad 8th generation, and iPod touch (6th generation)', '1 Mar 2020'],
];
const link = (id: string, text: string) => `<a href="https://support.apple.com/en-us/${id}" class="gb-anchor">${text}</a>`;
const macPage = (models: [string, string, string][]) =>
  models.map(([name, id, system]) => `<h2 class="gb-header">${name}</h2><p><b>Model Identifier: </b>${id}</p><p><b>Newest compatible operating system:</b> ${system}</p>`).join('');
const headings = (...names: string[]) => names.map((name) => `<h2>${name}</h2>`).join('');
const PAGES: Record<string, string> = {
  '100100': `${table(CURRENT)}<p>${link('100001', 'Apple security updates (2018 to 2021)')} ${link('100002', 'Apple security updates (2016 to 2017)')}</p>`,
  '100001': table(EARLIER),
  '102767': link('100003', 'Identify your Mac mini'),
  '100003': macPage([['Mac mini (2024)', 'Mac16,10, Mac16,11', 'macOS&nbsp;27 Golden&nbsp;Gate'], ['Mac mini (2018)', 'Macmini8,1', 'macOS Tahoe 26'], ['Mac mini (Late 2012)', 'Macmini6,1', 'macOS Catalina 10.15.7']]),
  '108044': headings('Find the model number', 'iPhone 11', 'iPhone SE (2nd generation)', 'iPhone 13'),
  '108043': headings('iPad (A16)', 'iPad (9th generation)', 'iPad (8th generation)'),
};
const NAMES = { 'iPhone12,1': 'iPhone 11', 'iPhone12,8': 'iPhone SE (2nd gen)', 'iPhone14,5': 'iPhone 13', 'iPad11,6': 'iPad 8 (WiFi)', 'iPad12,1': 'iPad (9th generation)', 'iPad15,7': 'iPad (A16)', 'iPad99,1': 'iPad Rumour' };
const phones = ['iPhone12,1', 'iPhone12,8', 'iPhone14,5'];
const entry = (ProductVersion: string, SupportedDevices: string[], PostingDate = '2026-12-14') => ({ ProductVersion, PostingDate, ExpirationDate: '2027-03-14', Build: '27A1', SupportedDevices });
const SERVICE = {
  PublicAssetSets: { iOS: [entry('27.1', [...phones, 'iPad12,1', 'iPad15,7', 'Watch7,1']), entry('26.2', ['iPad11,6'], '2026-12-20')], macOS: [entry('27.1', ['J1AP', 'J2AP'])] },
  AssetSets: { iOS: [entry('27.1', phones)], macOS: [entry('26.1', ['Mac-1'], '2026-12-21')] },
};
const BOARDS = { J2AP: { DeviceID: 'Mac17,5', MarketingName: 'MacBook Neo (2026)' }, J3AP: { DeviceID: 'Mac99,1', MarketingName: 'Not offered' } };
const MINIMUM: Minimum = { earlier: 1, modelPages: 1, macs: 3, rows: 4, models: 8, releases: { mac: 5, iphone: 4, ipad: 4 } };
const NOW = new Date('2026-12-30T04:00:00Z');

type Options = Parameters<typeof refresh>[0];
interface Run {
  pages?: Record<string, string>;
  service?: () => Promise<unknown>;
  lists?: Options['load']['lists'];
  cached?: AppleCatalog | null;
  committed?: AppleCatalog | null;
}
function run({ pages = {}, service = () => Promise.resolve(SERVICE), lists = () => Promise.resolve({ boards: BOARDS, names: [NAMES] }), cached = null, committed = null }: Run = {}) {
  const write = vi.fn<Options['write']>();
  const log = vi.fn<Options['log']>();
  const page = (id: string) => {
    const html = pages[id] ?? PAGES[id];
    return html === undefined ? Promise.reject(new Error(`${id}: HTTP 403`)) : Promise.resolve(html);
  };
  return { write, log, done: refresh({ load: { service, page, lists }, cached, committed, write, now: NOW, log, minimum: MINIMUM }) };
}

describe('names of Apple models', () => {
  it.each([
    ['iPad Pro 11-inch (3rd generation)', 'iPad Pro (11-inch) (3rd gen)'],
    ['iPad Pro 12.9-inch (2nd generation)', 'iPad Pro (12.9")(2nd generation)'],
    ['iPad Pro 11-inch', 'iPad Pro 11-inch (1st generation)'],
    ['iPad Air (4th generation)', 'iPad Air  (4th  generation)'],
    ['iPad Air 13\u2011inch (M4)', 'iPad Air 13-inch (M4) Wi-Fi + Cellular'],
    ['iPhone 6 Plus', 'iPhone 6+'],
    ['iPhone SE (2nd generation)', 'iPhone SE (2nd gen)'],
  ])('treats "%s" and "%s" as equal', (a, b) => expect(modelKey(a)).toBe(modelKey(b)));

  it.each([
    ['iPhone 13', 'iPhone 13 mini'],
    ['iPhone 6', 'iPhone 6s'],
    ['iPad Pro 11-inch (M4)', 'iPad Air 11-inch (M4)'],
    ['iPad (9th generation)', 'iPad mini (6th generation)'],
    ['MacBook Pro (14-inch, 2023)', 'MacBook Pro (14-inch, Nov 2023)'],
  ])('keeps "%s" and "%s" apart', (a, b) => expect(modelKey(a)).not.toBe(modelKey(b)));

  it('recognizes identifiers', () => {
    expect(['iPhone14,5', 'Mac16,10', 'MacBookPro18,3', 'iMacPro1,1'].every(isIdentifier)).toBe(true);
    expect(['iPhone 14', 'MacBook Pro', 'J274AP', 'MacPro7,1-Rack', ''].some(isIdentifier)).toBe(false);
  });
});

describe('Apple sources', () => {
  it('compares versions part by part', () => {
    expect(['26.10', '26.9.1', '27', '18.7', '26.9'].sort(compareVersions)).toEqual(['18.7', '26.9', '26.9.1', '26.10', '27']);
    expect(compareVersions('26', '26.0.0')).toBe(0);
    expect([majorOf('26.7.5'), majorOf('10.15.7'), majorOf('10.14')]).toEqual([26, 10.15, 10.14]);
  });

  it('reads security releases', () => {
    expect(parseSecurityPage(table(CURRENT), 11).slice(6, 7)).toEqual([{ name: 'macOS Tahoe 26.1', availableFor: 'macOS Tahoe', date: '2026-10-01', cve: false }]);
    expect(() => parseSecurityPage('<table></table>')).toThrow('only 0 security releases');
    expect(() => parseSecurityPage(table(CURRENT.map(([name, devices]) => [name, devices, 'soon'])))).toThrow('only 0 security releases');
  });

  it('reads the versions of each device class', () => {
    const read = (name: string, availableFor = '') => versionsOf({ name, availableFor }).map(({ item, version }) => `${item} ${version}`);
    expect(read('iOS 26.7.3 and iPadOS 26.7.3')).toEqual(['iphone 26.7.3', 'ipad 26.7.3']);
    expect(read('iPadOS 26.7.5')).toEqual(['ipad 26.7.5']);
    expect(read('macOS Big Sur 11.2.1, macOS Catalina 10.15.7 Supplemental Update')).toEqual(['mac 11.2.1', 'mac 10.15.7']);
    // Until version 12, iPads ran iOS.
    expect(read('iOS 12.5.7', 'iPhone 5s, iPad Air')).toEqual(['iphone 12.5.7', 'ipad 12.5.7']);
    expect(read('iOS 13.7', 'iPhone 6s and later, iPad Air 2 and later')).toEqual(['iphone 13.7', 'ipad 13.7']);
    // Security responses are additions to a version, and other products are no systems.
    expect([...read('Rapid Security Response iOS 16.5.1 (c) & iPadOS 16.5.1 (c)'), ...read('GarageBand for macOS 10.4.8'), ...read('tvOS 26.1')]).toEqual([]);
  });

  it('reads the models that a release is for', () => {
    const models = Object.fromEntries(Object.entries({ ...NAMES, 'iPad16,3': 'iPad Pro 11-inch (M4)', 'iPad16,5': 'iPad Pro 13-inch (M4)', 'iPad11,6': 'iPad (8th generation)' }).map(([id, name]) => [id, { name, max: 27 }]));
    const read = (text: string) => devicesOf(text, models);
    expect(read('iPhone SE 2nd generation and later').devices).toEqual(['iPhone12,8', 'iPhone14,5']);
    expect(read('iPhone 11 (all models), and iPad 8th generation').devices).toEqual(['iPad11,6', 'iPhone12,1']);
    expect(read('iPad (8th - 9th generation)').devices).toEqual(['iPad11,6', 'iPad12,1']);
    expect(read('iPad (9th generation - A16)').devices).toEqual(['iPad12,1', 'iPad15,7']);
    expect(read('iPad Pro 13-inch, iPad Pro 11-inch (M4)').devices).toEqual(['iPad16,3', 'iPad16,5']);
    expect(read('iPhone 11 and later, iPhone 77')).toMatchObject({ unknown: ['iPhone 77'] });
  });

  it('keeps only the devices that the views show', () => {
    const versions = parseVersionService(SERVICE).map(({ item, version, date, devices }) => [item, version, date, [...devices].length]);
    expect(versions).toContainEqual(['ipad', '27.1', '2026-12-14', 2]);
    expect(versions).toContainEqual(['iphone', '27.1', '2026-12-14', 3]);
    expect(versions.some(([item, version]) => item === 'iphone' && version === '26.2')).toBe(false);
    expect(() => parseVersionService({})).toThrow('contains no mac');
    expect(() => parseVersionService({ PublicAssetSets: { iOS: [{ ProductVersion: '27.1' }] } })).toThrow('unexpected entry');
  });

  it('reads the newest major version of every Mac', () => {
    const named = { Catalina: 10.15, 'High Sierra': 10.13 };
    const html = `${macPage([['Mac mini (2024)', 'Mac16,10, Mac16,11', 'macOS&nbsp;27 Golden&nbsp;Gate'], ['Mac Pro (2012)', 'MacPro5,1', 'macOS Catalina* 10.15.7'], ['Mac mini (2011)', 'Macmini5,1', 'macOS High Sierra'], ['Mac mini (2009)', 'Macmini3,1', 'OS X El Capitan 10.11.6']])}<h2>2016</h2><p>MacBook (Retina, 12-inch, Early 2016)</p><p>Model Identifier: MacBook9,1</p><p>Newest compatible operating system: macOS Tahoe 26</p>`;
    expect(parseMacModels(html, named).map(({ name, max }) => [name, max])).toEqual([['Mac mini (2024)', 27], ['Mac Pro (2012)', 10.15], ['Mac mini (2011)', 10.13], ['MacBook (Retina, 12-inch, Early 2016)', 26]]);
  });
});

describe('update of the Apple release data', () => {
  it('combines the sources', async () => {
    const { done, write, log } = run();
    const catalog = await done;
    expect(write).toHaveBeenCalledExactlyOnceWith(catalog);
    expect(log.mock.calls.flat().filter((line) => line.startsWith('::warning::'))).toEqual([]);
    const devices = (item: 'iphone' | 'ipad', version: string) => catalog.releases[item].filter((release) => release.version === version).map((release) => [release.date, catalog.sets[release.devices ?? -1]]);
    // The version service decides, although "and later" also covers other models.
    expect(devices('ipad', '26.2')).toEqual([['2026-12-20', ['iPad11,6']]]);
    expect(devices('iphone', '26.2')).toEqual([]);
    expect(devices('ipad', '27.1')).toEqual([['2026-12-14', ['iPad12,1', 'iPad15,7']]]);
    // A version that came to one model later.
    expect(devices('iphone', '13.4.1')).toEqual([['2020-04-07', ['iPhone12,1', 'iPhone12,8', 'iPhone14,5']]]);
    expect(catalog.releases.mac.map(({ version, date, cve }) => [version, date, cve])).toEqual([
      ['27.1', '2026-12-14', '2026-12-14'],
      ['27', '2026-09-14', '2026-09-14'],
      ['26.1', '2026-10-01', null],
      ['26', '2025-09-15', '2025-09-15'],
      ['11.1', '2020-12-14', '2020-12-14'],
      // Security updates of Catalina have no version of their own.
      ['10.15.7', '2020-09-24', '2020-12-14'],
    ]);
    expect(catalog.models).toMatchObject({ 'Mac16,11': { name: 'Mac mini (2024)', max: 27 }, 'Macmini8,1': { max: 26 }, 'Macmini6,1': { max: 10.15 }, 'Mac17,5': { name: 'MacBook Neo (2026)', max: 27 }, 'iPad11,6': { name: 'iPad (8th generation)', max: 26 } });
    expect(Object.keys(catalog.models)).not.toContain('Mac99,1');
    expect(catalog.systemNames).toMatchObject({ 26: 'Tahoe', 27: 'Golden Gate' });
  });

  it('explains a version that only one source contains', async () => {
    const service = { ...SERVICE, AssetSets: { iOS: [entry('27.2', phones)], macOS: [] } };
    const first = run({ service: () => Promise.resolve(service) });
    expect((await first.done).releases.iphone[0]).toMatchObject({ version: '27.2', cve: null });
    expect(first.log).toHaveBeenCalledWith('::warning::Apple release data: iphone 27.2 is not among the security releases');
    const second = run({ pages: { '100100': `${table([['macOS Golden Gate 27.2', 'macOS Golden Gate', '21 Dec 2026'], ...CURRENT])}${link('100001', 'Apple security updates (2018 to 2021)')}` } });
    await second.done;
    expect(second.log).toHaveBeenCalledWith('::warning::Apple release data: mac 27.2 is the newest security release, but not offered by the version service');
  });

  it('uses the last known names without the community lists', async () => {
    const committed = await run().done;
    const { done } = run({ committed, lists: (previous) => Promise.resolve({ boards: {}, names: [Object.fromEntries(Object.entries(previous?.models ?? {}).map(([id, { name }]) => [id, name]))] }) });
    expect((await done).models).toEqual(committed.models);
  });

  const broken: [string, Run, string][] = [
    ['the version service is unavailable', { service: () => Promise.reject(new Error('HTTP 403')) }, 'HTTP 403'],
    ['the version service answers with something else', { service: () => Promise.resolve({ error: 'busy' }) }, 'contains no mac'],
    ['a page is unavailable', { pages: { '100100': `${table(CURRENT)}${link('100009', 'Apple security updates (2018 to 2021)')}` } }, 'HTTP 403'],
    ['the links to earlier years are missing', { pages: { '100100': table(CURRENT) } }, 'only 0 pages for earlier years'],
    ['the table changed', { pages: { '100001': '<ul><li>macOS Catalina</li></ul>' } }, 'only 0 security releases'],
    ['the model pages changed', { pages: { '102767': '<p>Find your Mac</p>' } }, 'only 0 pages with Mac models'],
    ['the models are incomplete', { pages: { '100003': '<h2>Mac mini</h2>' } }, 'only 0 Mac models'],
    ['the newest major version is missing', { pages: { '100100': `${table(CURRENT.filter(([name]) => !name.includes('Gate')))}${link('100001', 'Apple security updates (2018 to 2021)')}` } }, 'mac'],
  ];
  it.each(broken)('keeps the last valid data if %s', async (_, options, message) => {
    const committed = await run().done;
    const cached = { ...committed, generatedAt: '2026-12-29T04:00:00.000Z' };
    const old = { ...committed, generatedAt: '2026-12-01T04:00:00.000Z' };
    const newerCache = run({ ...options, cached, committed: old });
    await expect(newerCache.done).rejects.toThrow(message);
    expect(newerCache.write).toHaveBeenCalledExactlyOnceWith(cached);
    // The committed file stays untouched if it is the newest one.
    const newerFile = run({ ...options, cached: old, committed: cached });
    await expect(newerFile.done).rejects.toThrow(message);
    expect(newerFile.write).not.toHaveBeenCalled();
  });

  it('rejects implausible data', async () => {
    const catalog = await run().done;
    const check = (change: Partial<AppleCatalog>, previous: AppleCatalog | null = null) => () => validateCatalog({ ...catalog, ...change }, previous, null, MINIMUM);
    expect(check({})).not.toThrow();
    expect(check({ releases: { ...catalog.releases, mac: catalog.releases.mac.map((release) => ({ ...release, date: '2027-01-01' })) } })).toThrow('implausible version mac');
    expect(check({ releases: { ...catalog.releases, ipad: catalog.releases.ipad.slice(1) } }, { ...catalog, releases: { ...catalog.releases, ipad: catalog.releases.ipad.slice(0, 5) } })).toThrow(/ipad/);
    expect(check({ models: Object.fromEntries(Object.entries(catalog.models).slice(0, 8)) }, catalog)).toThrow('models, previously');
  });
});

describe('committed Apple release data', () => {
  it('is valid', () => {
    expect(existsSync('public/data/apple-releases.json')).toBe(true);
    validateCatalog(JSON.parse(readFileSync('public/data/apple-releases.json', 'utf8')) as AppleCatalog, null);
  });
});
