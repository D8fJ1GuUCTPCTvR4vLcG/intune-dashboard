import { describe, expect, it } from 'vitest';
import { ageInDays, assessBios, biosByModel, biosKpis, biosName, compareInstalled, isLenovo, lenovoSupportUrl, machineTypeOf, parseInstalled, recentReleases, type BiosCatalog, type BiosRelease } from '../../src/domain/bios';
import { device } from './fixtures';

const release = (values: Partial<BiosRelease>): BiosRelease => ({ id: null, family: 'N9AE', code: null, number: null, date: '2026-06-01', severity: null, ...values });
const thinkPad = release({ id: 'N9AET93', code: '93', number: '1.58', severity: 1 });
const numberOnly = release({ family: 'N9DE', number: '1.27' });
const desktopA = release({ id: 'M9AKT59A', family: 'M9AK', code: '59', date: '2026-06-20', severity: 2 });
const desktopB = release({ id: 'M9BKT38A', family: 'M9BK', code: '38', date: '2026-01-10', severity: 3 });

const catalog: BiosCatalog = {
  generatedAt: '2026-06-30T00:00:00.000Z',
  sources: [],
  releases: [thinkPad, numberOnly, desktopA, desktopB],
  types: { '21ZA': { model: 'ThinkPad A', bios: [0] }, '21ZD': { model: 'ThinkPad D', bios: [1] }, '11ZC': { model: 'ThinkCentre C', bios: [2, 3] } },
};
let index = 0;
const lenovo = (model: string) => device({ id: `d${(index += 1)}`, manufacturer: 'LENOVO', model });
const assess = (model: string, version: string | null) => assessBios(lenovo(model), { version }, catalog);

describe('Lenovo devices', () => {
  it('includes clients in any spelling and excludes ThinkSystem servers', () => {
    expect(isLenovo({ manufacturer: 'LENOVO', model: '21ZA001' })).toBe(true);
    expect(isLenovo({ manufacturer: 'Lenovo', model: '82ZR' })).toBe(true);
    expect(isLenovo({ manufacturer: 'Lenovo', model: 'ThinkSystem SR650 V2' })).toBe(false);
    expect(isLenovo({ manufacturer: 'LENOVO', model: 'Lenovo ThinkSystem ST50' })).toBe(false);
    expect(isLenovo({ manufacturer: 'Fabrikam', model: '21ZA001' })).toBe(false);
  });

  it.each([
    ['21HH0013GE', '21HH'],
    ['21cbcto1ww', '21CB'],
    [' 82QT ', '82QT'],
    ['F0GV00ABGE', 'F0GV'],
    ['ThinkPad X1', null],
    ['2023 Edition', null],
    ['21H', null],
    ['Virtual Machine', null],
    ['', null],
  ])('machine type of "%s"', (model, expected) => expect(machineTypeOf(model)).toBe(expected));
});

describe('installed version', () => {
  it.each([
    ['M1XKT63A_1.0.0.3F', 'M1XK', '63', null],
    ['N3AET93W (1.58 )', 'N3AE', '93', '1.58'],
    ['N3AET93W(1.58)', 'N3AE', '93', '1.58'],
    ['M47KT42A', 'M47K', '42', null],
    ['J2CN40WW', 'J2CN', '40', null],
    ['A8CN47WW(V3.00)', 'A8CN', '47', null],
    ['1.27', null, null, '1.27'],
  ])('reads "%s"', (text, family, code, number) => expect(parseInstalled(text)).toEqual({ family, code, number }));

  it.each(['', 'Default string', 'IDCODE (1.27 )', 'N3AET93W extra'])('does not guess "%s"', (text) => expect(parseInstalled(text)).toBeNull());
});

describe('comparison', () => {
  const status = (text: string, releases: BiosRelease[]) => compareInstalled(text, releases).status;

  it('compares IDs within a family', () => {
    expect([status('N9AET92W (1.57 )', [thinkPad]), status('N9AET93W (1.58 )', [thinkPad]), status('N9AET93W', [thinkPad])]).toEqual(['outdated', 'current', 'current']);
    // After 99 follows A0, which a comparison of numbers would miss.
    expect(status('N9AET99W', [release({ code: 'A0' })])).toBe('outdated');
  });

  it('counts a newer version as up to date and says so', () => {
    expect(compareInstalled('N9AETA1W (1.66 )', [thinkPad])).toMatchObject({ status: 'current', note: expect.stringContaining('neuer als der Lenovo-Katalog') as string });
  });

  it('compares numbers by value if the catalog has no ID', () => {
    expect([status('N9DET09W (1.9 )', [release({ family: 'N9DE', number: '1.10' })]), status('N9DET27W (1.27 )', [numberOnly])]).toEqual(['outdated', 'current']);
    expect([status('1.26', [numberOnly]), status('1.27', [numberOnly])]).toEqual(['outdated', 'current']);
  });

  it('uses the entry of the installed family, not the newest one', () => {
    expect(compareInstalled('M9BKT38A', [desktopA, desktopB])).toMatchObject({ status: 'current', latest: desktopB });
    expect(compareInstalled('M9AKT58A', [desktopA, desktopB])).toMatchObject({ status: 'outdated', latest: desktopA });
  });

  it.each([
    ['another family', 'M9CKT10A', [desktopA], 'BIOS-Familie M9CK'],
    ['only a number, several families', '1.27', [desktopA, desktopB], 'mehrere BIOS-Familien'],
    ['ID without number against a number', 'N9DET27W', [numberOnly], 'unterschiedliche Formate'],
    ['number against an ID', '1.27', [desktopA], 'unterschiedliche Formate'],
    ['unknown format', 'Default string', [thinkPad], 'Format der installierten Version'],
  ])('does not assess %s', (_, text, releases, note) => {
    expect(compareInstalled(text, releases)).toMatchObject({ status: 'incomparable', note: expect.stringContaining(note) as string });
  });
});

describe('status of a device', () => {
  it('covers every reason', () => {
    expect(assess('21ZA001', 'N9AET93W (1.58 )')).toMatchObject({ status: 'current', machineType: '21ZA', modelName: 'ThinkPad A', installed: 'N9AET93W (1.58 )' });
    expect(assess('21ZX001', '1.0').status).toBe('notInCatalog');
    expect(assess('ThinkPad', '1.0')).toMatchObject({ status: 'notInCatalog', machineType: null, note: expect.stringContaining('kein Lenovo-Maschinentyp') as string });
    expect(assess('21ZA001', ' ')).toMatchObject({ status: 'noData', installed: null, latest: thinkPad });
    expect(assessBios(lenovo('21ZA001'), 'failed', catalog)).toMatchObject({ status: 'failed', pending: false });
  });

  it('has no status while loading or without catalog', () => {
    expect(assessBios(lenovo('21ZA001'), undefined, catalog)).toMatchObject({ status: null, pending: true, latest: thinkPad });
    expect(assessBios(lenovo('21ZA001'), { version: 'N9AET93W' }, null)).toMatchObject({ status: null, pending: false, installed: 'N9AET93W', latest: null });
  });
});

describe('figures', () => {
  const items = [
    assess('21ZA001', 'N9AET93W'),
    assess('21ZA001', 'N9AET90W'),
    assess('11ZC001', 'M9BKT30A'),
    assess('11ZC001', null),
    assess('99ZZ001', '1.0'),
    assessBios(lenovo('21ZA001'), 'failed', catalog),
    assessBios(lenovo('21ZA001'), undefined, catalog),
  ];

  it('separates assessable from other devices', () => {
    expect(biosKpis(items)).toEqual({
      total: 7, checked: 6, assessable: 3, outdatedCritical: 1, notAssessable: 3,
      status: { current: 1, outdated: 2, incomparable: 0, notInCatalog: 1, noData: 1, failed: 1 },
    });
  });

  it('lists the BIOS of the family in use per machine type', () => {
    expect(biosByModel(items).map(({ machineType, latest, devices, outdated }) => [machineType, latest.id, devices, outdated])).toEqual([
      ['21ZA', 'N9AET93', 4, 1],
      ['11ZC', 'M9BKT38A', 2, 1],
    ]);
  });

  it('counts machine types with a recent release', () => {
    expect(recentReleases(biosByModel(items), '2026-06-08')).toEqual([{ days: 7, types: 1 }, { days: 30, types: 1 }, { days: 90, types: 1 }, { days: 180, types: 2 }]);
    expect([ageInDays('2026-06-01', '2026-06-08'), ageInDays(null, '2026-06-08')]).toEqual([7, null]);
  });

  it('names versions and links to Lenovo only', () => {
    expect([biosName(thinkPad), biosName(desktopA), biosName(numberOnly)]).toEqual(['1.58 (N9AET93)', 'M9AKT59A', '1.27']);
    expect(new URL(lenovoSupportUrl('21ZA')).host).toBe('pcsupport.lenovo.com');
  });
});
