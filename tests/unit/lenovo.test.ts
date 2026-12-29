import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareBios, parseBiosId, parseBiosLevel } from '../../scripts/lib/bios-id.mjs';
import {
  buildCatalog,
  newestReleases,
  parseMainCatalog,
  parseMainVersion,
  parseModelCatalog,
  parseModelList,
  parseOldCatalog,
  parsePackage,
  validateCatalog,
} from '../../scripts/lib/parse-lenovo.mjs';
import type { BiosCatalog, BiosRelease } from '../../src/domain/bios';

/** Minimal documents in the format of the Lenovo catalogs, with invented versions. */
const mainXml = `\uFEFF<ModelList version="1.0">
  <Model name="ThinkPad A1 &amp; B1 Type 21ZA 21ZB" arch="Intel"><Types><Type>21za</Type><Type>21ZB</Type></Types>
    <BIOS version="1.58" image="n9ae" date="2026-12-07" crc="x">https://download.lenovo.com/a.exe</BIOS></Model>
  <Model name="ThinkCentre C1"><Types><Type>11ZC</Type></Types><BIOS version="M9XKT63A_1.0.0.3F" image="m9xk" date="2026-04-25">x</BIOS></Model>
  <Model name="No BIOS"><Types><Type>10ZD</Type></Types><BIOS version="" image="" date="">x</BIOS></Model>
</ModelList>`;
const packageXml = (attributes: string, detect: string, severity = 1, date = '2026-12-09') =>
  `<?xml version="1.0"?><Package ${attributes}><Severity type="${severity}" /><ReleaseDate>${date}</ReleaseDate><DetectInstall>${detect}</DetectInstall><Dependencies><_Bios><Level>N9AET10*</Level></_Bios></Dependencies></Package>`;
const levels = (...items: string[]) => `<_Bios>${items.map((level) => `<Level>${level}</Level>`).join('')}</_Bios>`;
const release = (values: Partial<BiosRelease>): BiosRelease => ({ id: null, family: 'N9AE', code: null, number: null, date: null, severity: null, ...values });

describe('BIOS IDs', () => {
  it.each([
    ['N3AET93W', 'N3AE', '93'],
    ['N32ETA4W', 'N32E', 'A4'],
    ['M1XKT63A', 'M1XK', '63'],
    ['M1AKT5AA', 'M1AK', '5A'],
    ['O2VKTB1A', 'O2VK', 'B1'],
    ['JDET69WW', 'JDET', '69'],
    ['GJETA4WW', 'GJET', 'A4'],
    ['J4ET93WW', 'J4ET', '93'],
    ['j2cn40ww', 'J2CN', '40'],
    ['FBKTE0AUS', 'FBKT', 'E0'],
  ])('reads %s', (id, family, code) => expect(parseBiosId(id)).toMatchObject({ family, code }));

  it.each([
    ['N3AET93*', 'N3AET93', '93'],
    ['M18KT36A', 'M18KT36', '36'],
    ['JDET69*', 'JDET69', '69'],
    ['G3ETB6WW', 'G3ETB6', 'B6'],
    ['EGCN41W*', 'EGCN41', '41'],
    ['A8CN47WW(V3.00)', 'A8CN47', '47'],
  ])('reads level %s', (level, id, code) => expect(parseBiosLevel(level)).toEqual({ id, family: id.slice(0, 4), code }));

  it.each(['', '1.27', 'Default string', 'VMW71.00V', 'N3AET93'])('rejects "%s"', (text) => expect(parseBiosId(text)).toBeNull());

  it('orders codes beyond 99 and numbers by value', () => {
    const code = (a: string, b: string) => compareBios({ code: a, number: null }, { code: b, number: null });
    const number = (a: string, b: string) => compareBios({ code: null, number: a }, { code: null, number: b });
    expect([code('99', 'A0'), code('5A', '59'), code('63', '63')]).toEqual([-1, 1, 0]);
    expect([number('1.9', '1.10'), number('1.58', '1.58'), number('2.0', '1.99')]).toEqual([-1, 0, 1]);
    expect(number('1.27', '1.0.0.27')).toBeNull();
    expect(compareBios({ code: '93', number: null }, { code: null, number: '1.58' })).toBeNull();
  });
});

describe('Lenovo catalogs', () => {
  it('reads models, machine types and BIOS versions of the main catalog', () => {
    expect(parseMainCatalog(mainXml)).toEqual([
      { name: 'ThinkPad A1 & B1', types: ['21ZA', '21ZB'], bios: [{ version: '1.58', family: 'N9AE', date: '2026-12-07' }] },
      { name: 'ThinkCentre C1', types: ['11ZC'], bios: [{ version: 'M9XKT63A_1.0.0.3F', family: 'M9XK', date: '2026-04-25' }] },
      { name: 'No BIOS', types: ['10ZD'], bios: [] },
    ]);
    expect(() => parseMainCatalog('<html></html>')).toThrow('no models');
  });

  it('reads the lists of further machine types', () => {
    expect(parseModelList('\uFEFF[{"name":"IdeaPad 1 14Z7 (82ZR, 82ZS)"},{"name":"-UEFI Diagnostics V4"},{"name":"AIO 3 (F0ZV)"},{"name":"Book (2019)"}]')).toEqual([
      ['82ZR', 'IdeaPad 1 14Z7'], ['82ZS', 'IdeaPad 1 14Z7'], ['F0ZV', 'AIO 3'], ['2019', 'Book'],
    ]);
    expect(parseOldCatalog('<Products><Product model="x"><Queries><Types><Type>20ZL</Type></Types><Version>Lenovo Tablet Z</Version></Queries></Product></Products>')).toEqual([['20ZL', 'Lenovo Tablet Z']]);
  });

  it('selects BIOS packages from Lenovo only', () => {
    const item = (url: string, category: string) => `<package><location>${url}</location><category>${category}</category><checksum type="sha256">abc</checksum></package>`;
    const xml = `<packages count="3">${item('https://download.lenovo.com/b.xml', 'BIOS UEFI')}${item('https://download.lenovo.com/c.xml', 'Audio')}${item('https://test.example/d.xml', 'BIOS UEFI')}</packages>`;
    expect(parseModelCatalog(xml)).toEqual([{ url: 'https://download.lenovo.com/b.xml', checksum: 'abc' }]);
    expect(() => parseModelCatalog('<html></html>')).toThrow('unexpected content');
  });

  it('reads version, ID, date and severity of a package', () => {
    const common = { date: '2026-12-09', severity: 1 };
    expect(parsePackage(packageXml('name="BIOS_N9AUJ" version="1.58"', levels('N9AET93*')))).toEqual([{ id: 'N9AET93', family: 'N9AE', code: '93', number: '1.58', ...common }]);
    expect(parsePackage(packageXml('name="BIOS_N9BUJ" version="1.40/1.38"', levels('R9FET66*', 'R9PET46*')))).toEqual([
      { id: 'R9FET66', family: 'R9FE', code: '66', number: '1.40', ...common },
      { id: 'R9PET46', family: 'R9PE', code: '46', number: '1.38', ...common },
    ]);
    expect(parsePackage(packageXml('name="BIOS_R9U" version="1.49.1.16"', levels('R92ET76*')))[0]).toMatchObject({ number: '1.49' });
    expect(parsePackage(packageXml('name="BIOS_M9X" version="M9XKT63A"', levels('M9XKT63*')))[0]).toMatchObject({ id: 'M9XKT63', number: null });
    expect(parsePackage(packageXml('name="FWU_N9DUJ" version="1.27"', '<_Firmware/>'))).toEqual([{ id: null, family: 'N9DE', code: null, number: '1.27', ...common }]);
  });

  it('skips a family with two branches in one package', () => {
    expect(parsePackage(packageXml('name="BIOS_ZZCN" version="ZZCN29WW_ZZCN85WW"', levels('ZZCN29W*', 'ZZCN85W*')))).toEqual([]);
  });

  it('ignores packages of the embedded controller', () => {
    expect(parsePackage(packageXml('name="BIOS_N9TUJ_EC" version="1.22"', '<_EmbeddedControllerVersion/>'))).toEqual([]);
    expect(parsePackage(packageXml('name="BIOS_N9JUJ_ECP" version="(none)-1.12"', '<_EmbeddedControllerVersion/>'))).toEqual([]);
  });

  it.each([
    ['1.58', 'N9AE', [['N9AE', null, '1.58']]],
    ['M9XKT63A_1.0.0.3F', 'M9XK', [['M9XK', '63', null]]],
    ['M9AKT5AA', 'M9AK', [['M9AK', '5A', null]]],
    ['1.85_1.26', 'N9AE', [['N9AE', null, '1.85']]],
    ['1.45.1.11', 'R96E', [['R96E', null, '1.45']]],
    ['BIOS1.64_EC1.35', 'R93E', [['R93E', null, '1.64']]],
    ['BIOS1.52EC1.35', 'R9FE', [['R9FE', null, '1.52']]],
    ['BIOS1.19', 'N9GE', [['N9GE', null, '1.19']]],
    ['1.30-1.28(JZET69WW-JZHT66WW)', 'JZET', [['JZET', '69', '1.30']]],
    ['R9FET66W(1.40)_R9PET46W(1.38)', 'R9FP', [['R9FE', '66', '1.40'], ['R9PE', '46', '1.38']]],
    ['(none)-1.12', 'N9JE', []],
  ])('reads main catalog version %s', (version, family, expected) => {
    const found = parseMainVersion({ version, family, date: null }, []);
    expect(found.map((item) => [item.family, item.code, item.number])).toEqual(expected);
  });

  it('does not take the number of another family', () => {
    const other = [release({ family: 'JZGT', number: '1.20' })];
    expect(parseMainVersion({ version: '1.20_1.32', family: 'JZFT', date: null }, other)).toMatchObject([{ family: 'JZFT', number: '1.32' }]);
  });
});

describe('newest release and severity', () => {
  const packaged = release({ id: 'N9AET93', code: '93', number: '1.58', date: '2026-12-09', severity: 1 });

  it('adds ID and severity to the same version of the main catalog and keeps its date', () => {
    expect(newestReleases([release({ number: '1.58', date: '2026-12-07' })], [packaged])).toEqual([{ ...packaged, date: '2026-12-07' }]);
  });

  it('shows no severity if the main catalog is newer', () => {
    expect(newestReleases([release({ number: '1.59', date: '2026-12-20' })], [packaged])).toEqual([release({ number: '1.59', date: '2026-12-20' })]);
  });

  it('uses the package if it is newer, regardless of the date', () => {
    expect(newestReleases([release({ number: '1.57', date: '2026-12-28' })], [packaged])).toEqual([packaged]);
  });

  it('keeps one release per family', () => {
    const other = release({ id: 'M9BKT38', family: 'M9BK', code: '38', severity: 2 });
    expect(newestReleases([release({ family: 'M9AK', code: '59' })], [other]).map((item) => item.family)).toEqual(['M9AK', 'M9BK']);
  });

  it('shows no severity if equal packages disagree', () => {
    expect(newestReleases([], [packaged, { ...packaged, severity: 2 }])[0]?.severity).toBeNull();
  });
});

describe('static BIOS data', () => {
  const input = {
    models: parseMainCatalog(mainXml),
    further: [['82ZR', 'IdeaPad Z'], ['82ZX', 'Without BIOS'], ['21ZA', 'Known type']] as [string, string][],
    packagesOf: (type: string) => (type === '82ZR' ? [release({ id: 'ZZCN40', family: 'ZZCN', code: '40', date: '2026-10-01', severity: 2 })] : []),
    generatedAt: '2026-12-29T00:00:00.000Z',
    sources: [],
  };
  const catalog = buildCatalog(input);
  const minimum = { types: 4, releases: 3, severity: 0.2 };

  it('contains every machine type with a BIOS and shares equal releases', () => {
    expect(Object.keys(catalog.types).sort()).toEqual(['11ZC', '21ZA', '21ZB', '82ZR']);
    expect(catalog.types['21ZA']).toEqual({ model: 'ThinkPad A1 & B1', bios: [0] });
    expect(catalog.types['21ZB']?.bios).toEqual([0]);
    expect(catalog.releases).toHaveLength(3);
  });

  it('accepts complete data and rejects incomplete or implausible data', () => {
    expect(() => validateCatalog(catalog, null, minimum)).not.toThrow();
    expect(() => validateCatalog(catalog, null)).toThrow('only 4 machine types');
    const larger: BiosCatalog = { ...catalog, types: { ...catalog.types, '1111': { model: '', bios: [0] } } };
    expect(() => validateCatalog(catalog, larger, minimum)).toThrow('previously 5');
    expect(() => validateCatalog(catalog, null, { ...minimum, severity: 0.9 })).toThrow('severity known');
    expect(() => validateCatalog({ ...catalog, releases: catalog.releases.map((item) => ({ ...item, date: '2027-12-01' })) }, null, minimum)).toThrow('implausible');
  });
});

describe('committed BIOS data', () => {
  it('is valid', () => {
    expect(existsSync('public/data/lenovo-bios.json')).toBe(true);
    validateCatalog(JSON.parse(readFileSync('public/data/lenovo-bios.json', 'utf8')) as BiosCatalog, null);
  });
});
