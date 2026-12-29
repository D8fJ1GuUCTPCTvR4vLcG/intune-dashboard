import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/i18n/i18n';
import { computeKpis } from '../../src/domain/kpis';
import { highlight, matchesSearch, parseSearch } from '../../src/domain/search';
import { computeUpdateAlerts } from '../../src/domain/updateAlerts';
import { defaultState, filterDevices, filterOptions, formatHash, isFiltered, noDrillDown, paginate, parseHash, sortDevices, toggle, type ViewState } from '../../src/domain/view';
import { device as base } from './fixtures';

const { compare } = createI18n('de');

const device = (values: Parameters<typeof base>[0]) => base({ manufacturer: 'Testwerk', ...values });

const risk = (score: number, level: 'low' | 'medium' | 'high' | 'critical') => ({ score, level, reasons: [] });
const devices = [
  device({ id: 'a', name: 'CON-BER-1000', company: 'Contoso GmbH', user: 'Anna Muster', upn: 'anna@demo.example', updateRisk: risk(10, 'low') }),
  device({
    id: 'b', name: 'CON-HAM-1001', company: 'Contoso Retail', user: 'Ben Weber', build: '19045.800', osFamily: 'Windows 10', featureVersion: '22H2 (Windows 10)',
    patchLevel: 'behind1', monthsBehind: 1, supported: false, manufacturer: 'Northwind', updateRisk: risk(40, 'medium'),
  }),
  device({
    id: 'c', name: 'FAB-MUC-1002', company: 'Fabrikam AG', user: 'Clara Vorlage', serialNumber: 'XYZ9', patchLevel: 'behind3plus', monthsBehind: 5, stale: true,
    lastSync: '2026-05-01T00:00:00Z', patchMonth: '2026-01', kb: 'KB9000100', build: '26100.100', threat: 'high', updateRisk: risk(80, 'critical'),
  }),
  device({ id: 'd', name: 'FAB-MUC-1003', company: 'Fabrikam AG', user: '', upn: '', serialNumber: '', lastSync: null, build: '26100.10248' }),
];
const state = (values: Partial<ViewState>): ViewState => ({ ...defaultState(), ...values });
const ids = (list: { id: string }[]) => list.map((item) => item.id).join('');
const find = (values: Partial<ViewState>) => ids(filterDevices(devices, state(values)));

describe('search', () => {
  it.each([
    ['', 'abcd'],
    ['   ', 'abcd'],
    ['con-ber', 'a'],
    ['FABRIKAM', 'cd'],
    ['con weber', 'b'],
    ['19045.8', 'b'],
    ['22h2', 'b'],
    ['xyz9', 'c'],
    ['user:clara', 'c'],
    ['benutzer:clara', 'c'],
    ['gerät:muc', 'cd'],
    ['company:"contoso retail"', 'b'],
    ['firma:"contoso retail"', 'b'],
    ['"contoso retail"', 'b'],
    ['fab -1003', 'c'],
    ['-firma:fabrikam', 'ab'],
    ['kb:9000100', 'c'],
    ['modell:northwind', 'b'],
    ['-win10', 'acd'],
    ['build:26100.1', 'cd'],
    ['foo:bar', ''],
    ['"open phrase', ''],
  ])('finds %j', (q, expected) => expect(find({ q })).toBe(expected));

  it('finds missing values with the word of either language', () => {
    const list = [device({ id: 'x', company: '' }), device({ id: 'y', featureVersion: '', build: '', osFamily: 'other' }), device({ id: 'z' })];
    const found = (q: string) => ids(filterDevices(list, state({ q })));
    expect(['unbekannt', 'unknown', 'firma:unbekannt', 'company:unknown', 'build:unknown', '-unknown'].map(found)).toEqual(['xy', 'xy', 'x', 'x', 'y', 'z']);
  });

  it('treats an unknown field as text', () => expect(parseSearch('10:30')).toEqual([{ value: '10:30', field: null, negate: false }]));

  it('marks matches, but only in the named field', () => {
    expect(highlight('CON-BER-1000', parseSearch('ber'), 'name')).toEqual([
      { text: 'CON-', match: false },
      { text: 'BER', match: true },
      { text: '-1000', match: false },
    ]);
    expect(highlight('CON-BER', parseSearch('user:ber'), 'name').some((part) => part.match)).toBe(false);
    expect(highlight('CON-BER', parseSearch('-ber'), 'name').some((part) => part.match)).toBe(false);
    expect(highlight('İber', parseSearch('ber'), 'name')).toEqual([{ text: 'İber', match: false }]);
  });

  it('filters 50,000 devices within 100 ms once the text index exists', () => {
    const many = Array.from({ length: 50_000 }, (_, index) => device({ id: String(index), name: `DEV-${index}`, company: `Firma ${index % 40}` }));
    filterDevices(many, state({ q: 'warm' }));
    // The fastest of several runs counts, because other programs can only make a run slower.
    const durations = Array.from({ length: 5 }, () => {
      const started = performance.now();
      expect(filterDevices(many, state({ q: 'dev-4999', company: ['Firma 39', 'Firma 1'] })).length).toBeGreaterThan(0);
      return performance.now() - started;
    });
    expect(Math.min(...durations)).toBeLessThan(100);
    expect(matchesSearch(device({}), [])).toBe(true);
  });
});

describe('filters', () => {
  it.each([
    [{ company: ['Contoso GmbH', 'Contoso Retail'] }, 'ab'],
    [{ company: ['Fabrikam AG'], q: 'contoso' }, ''],
    [{ status: ['behind1', 'behind3plus'] }, 'bc'],
    [{ os: ['Windows 10'] }, 'b'],
    [{ version: ['24H2 (Windows 11)'], company: ['Fabrikam AG'] }, 'cd'],
    [{ sync: 'stale' }, 'c'],
    [{ sync: 'active' }, 'abd'],
    [{ unsupported: true }, 'b'],
    [{ risk: ['critical'] }, 'c'],
    [{ month: ['2026-01'] }, 'c'],
    [{ threat: ['high'] }, 'c'],
    [{ manufacturer: ['Northwind'], build: ['19045.800'] }, 'b'],
  ] as [Partial<ViewState>, string][])('applies %j', (values, expected) => expect(find(values)).toBe(expected));

  it('counts options against the other filters and keeps selected values', () => {
    expect(filterOptions(devices, state({ company: ['Fremd'], q: 'fab' }), 'company', compare)).toEqual([['Fabrikam AG', 2], ['Fremd', 0]]);
    expect(filterOptions(devices, state({}), 'build', compare).map(([value]) => value)).toEqual(['26100.10248', '26100.600', '26100.100', '19045.800']);
  });

  it('knows whether anything is filtered and resets drill-downs only', () => {
    expect(isFiltered(state({ sort: 'name', page: 2 }))).toBe(false);
    expect(isFiltered(state({ q: 'x' }))).toBe(true);
    expect({ ...state({ q: 'x', company: ['A'], status: ['current'] }), ...noDrillDown(), company: ['A'] }).toEqual(state({ q: 'x', company: ['A'] }));
    expect(toggle(toggle(['a'], 'b'), 'a')).toEqual(['b']);
  });
});

describe('sorting and paging', () => {
  it('keeps missing values last in both directions', () => {
    const order = (sort: ViewState['sort'], descending: boolean) => ids(sortDevices(devices, { sort, descending }, compare));
    expect(order('sync', true)).toBe('abcd');
    expect(order('sync', false)).toBe('cabd');
    expect(order('user', false).at(-1)).toBe('d');
    expect(order('user', true).at(-1)).toBe('d');
    expect(order('risk', true)).toBe('cbad');
    expect(order('months', false)).toBe('adbc');
  });

  it('sorts builds numerically', () => expect(ids(sortDevices(devices, { sort: 'build', descending: false }, compare))).toBe('bcad'));

  it('puts devices without company last, whatever the language calls them', () => {
    const list = [device({ id: 'x', company: '' }), device({ id: 'y', company: 'Zeta' }), device({ id: 'z', company: 'Alpha' })];
    expect([false, true].map((descending) => ids(sortDevices(list, { sort: 'company', descending }, compare)))).toEqual(['zyx', 'yzx']);
    expect(filterOptions(list, state({}), 'company', compare).map(([value]) => value)).toEqual(['Alpha', 'Zeta', '']);
  });

  it('clamps the page', () => {
    const items = Array.from({ length: 53 }, (_, index) => index);
    expect(paginate(items, 3, 25)).toEqual({ items: [50, 51, 52], page: 3, pages: 3 });
    expect(paginate(items, 99, 25).page).toBe(3);
    expect(paginate([], 1, 25)).toEqual({ items: [], page: 1, pages: 1 });
  });
});

describe('URL fragment', () => {
  it('restores every part of the state', () => {
    const full = state({
      company: ['Müller & Söhne', 'A=B?#', 'a, b'], q: 'user:anna "x y"', status: ['behind1'], risk: ['high'], threat: ['none'], month: ['unknown'], os: ['Windows 10'],
      sync: 'stale', unsupported: true, sort: 'name', descending: false, page: 3, size: 100,
    });
    expect(parseHash(formatHash('patches', full))).toEqual({ view: 'patches', section: null, state: full });
  });

  it('keeps default values out of the link', () => expect(formatHash('overview', defaultState())).toBe('#/overview'));

  it('still opens links of the earlier version', () => {
    expect(parseHash('#/devices?company=Contoso&version=24H2+%28Windows+11%29&build=26100.600&manufacturer=Fabrikam')).toEqual({
      view: 'overview',
      section: 'devices',
      state: state({ company: ['Contoso'], version: ['24H2 (Windows 11)'], build: ['26100.600'], manufacturer: ['Fabrikam'] }),
    });
    expect(parseHash('#/trend')).toMatchObject({ view: 'overview', section: 'trend' });
    expect(parseHash('#/risk')).toMatchObject({ view: 'alerts', section: 'threats' });
    for (const view of ['overview', 'patches', 'alerts', 'permissions']) expect(parseHash(`#/${view}`)).toMatchObject({ view, section: null });
  });

  it('keeps the filters and the order of the BIOS view to that view', () => {
    const bios = { ...defaultState('bios'), company: ['Contoso'], bios: ['outdated'], severity: ['critical'], machine: ['21ZA', 'none'], sort: 'released' as const, descending: true, page: 2 };
    const link = formatHash('bios', bios);
    expect(link).toBe('#/bios?company=Contoso&bios=outdated&severity=critical&machine=21ZA&machine=none&sort=released&dir=desc&page=2');
    expect(parseHash(link)).toEqual({ view: 'bios', section: null, state: bios });
    expect(formatHash('overview', bios)).toBe('#/overview?company=Contoso&page=2');
    expect(parseHash('#/overview?bios=outdated&machine=21ZA').state).toEqual(defaultState());
    expect(formatHash('bios', defaultState('bios'))).toBe('#/bios');
    expect(parseHash('#/bios?sort=risk&bios=evil&severity=1').state).toEqual(defaultState('bios'));
  });

  it('opens links with the German values of older versions', () => {
    expect(parseHash('#/overview?company=Unbekannt&company=Contoso&version=Unbekannt&build=Unbekannt&manufacturer=Unbekannt&os=Andere').state).toEqual(
      state({ company: ['', 'Contoso'], version: [''], build: [''], manufacturer: [''], os: ['other'] }),
    );
  });

  it('writes missing values without a word of any language', () => {
    const missing = state({ company: ['', 'Contoso'], build: [''], os: ['other'] });
    expect(formatHash('overview', missing)).toBe('#/overview?company=&company=Contoso&build=&os=other');
    expect(parseHash(formatHash('overview', missing)).state).toEqual(missing);
  });

  it('separates a company that is called "Unbekannt" from a missing one', () => {
    const real = state({ company: ['Unbekannt'] });
    expect(formatHash('overview', real)).toBe('#/overview?company=Unbekannt&v=2');
    expect(parseHash(formatHash('overview', real)).state).toEqual(real);
    const list = [device({ id: 'x', company: 'Unbekannt' }), device({ id: 'y', company: '' })];
    expect(ids(filterDevices(list, real))).toBe('x');
    expect(ids(filterDevices(list, state({ company: [''] })))).toBe('y');
  });

  it('ignores invalid values', () => {
    expect(parseHash('#/nope?foo=1&sort=evil&dir=sideways&page=-4&size=7&status=evil&sync=x&risk=')).toEqual({
      view: 'overview',
      section: null,
      state: state({ descending: false }),
    });
    expect(parseHash('')).toEqual({ view: 'overview', section: null, state: defaultState() });
  });
});

describe('key figures', () => {
  it('counts levels, versions, months and companies', () => {
    const kpis = computeKpis(devices);
    expect(kpis).toMatchObject({ total: 4, stale: 1, windows10: 1, windows11: 3, unsupported: 1, averageRisk: 33 });
    expect(kpis.level).toEqual({ current: 2, behind1: 1, behind2: 0, behind3plus: 1, unknown: 0 });
    expect(kpis.risk).toEqual({ low: 2, medium: 1, high: 0, critical: 1 });
    expect(kpis.versions).toEqual([
      { key: '24H2 (Windows 11)', count: 3 },
      { key: '22H2 (Windows 10)', count: 1 },
    ]);
    expect(kpis.months).toEqual([{ month: '2026-01', count: 1 }, { month: '2026-06', count: 3 }]);
    expect(kpis.companies.map(({ company, total, current }) => [company, total, current])).toEqual([
      ['Contoso Retail', 1, 0],
      ['Fabrikam AG', 2, 1],
      ['Contoso GmbH', 1, 1],
    ]);
  });

  it('orders versions by age and puts unknown values last', () => {
    const list = ['1809 (Windows 10)', '', '22H2 (Windows 10)', '21H2 (Windows 11)', '26H1 (Windows 11)'].map((featureVersion) => device({ featureVersion, patchMonth: null }));
    expect(computeKpis([...list, device({})]).versions.map(({ key }) => key)).toEqual([
      '26H1 (Windows 11)', '24H2 (Windows 11)', '21H2 (Windows 11)', '22H2 (Windows 10)', '1809 (Windows 10)', '',
    ]);
    expect(computeKpis([...list, device({})]).months.map(({ month }) => month)).toEqual(['2026-06', 'unknown']);
  });

  it('handles an empty selection and missing release data', () => {
    expect(computeKpis([])).toMatchObject({ total: 0, averageRisk: null, companies: [] });
    expect(computeKpis([device({ updateRisk: null })])).toMatchObject({ averageRisk: null, risk: { low: 0 }, companies: [{ averageRisk: null }] });
  });
});

describe('update alerts', () => {
  const list = [...devices, device({ id: 'e', patchLevel: 'behind3plus', monthsBehind: 3 }), device({ id: 'f', patchLevel: 'unknown' }), device({ id: 'g', supported: false })];

  it('raises alerts whose filter selects exactly the affected devices', () => {
    const alerts = computeUpdateAlerts(list);
    expect(alerts.map(({ id, severity }) => [id, severity])).toEqual([
      ['stuck', 'critical'],
      ['unsupported-windows-11', 'serious'],
      ['unsupported-windows-10', 'serious'],
      ['stale', 'warning'],
      ['unknown-build', 'warning'],
    ]);
    expect(alerts.map(({ filter }) => ids(filterDevices(list, state(filter))))).toEqual(['e', 'g', 'b', 'c', 'f']);
    for (const { count, filter } of alerts) expect(filterDevices(list, state(filter))).toHaveLength(count);
    expect(alerts.map(({ count }) => count)).toEqual([1, 1, 1, 1, 1]);
  });

  it('stays silent when nothing is wrong', () => expect(computeUpdateAlerts([device({})])).toEqual([]));
});
