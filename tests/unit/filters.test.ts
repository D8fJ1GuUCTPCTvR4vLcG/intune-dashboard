import { describe, expect, it } from 'vitest';
import { resolveCompany } from '../../src/domain/company';
import { toCsv } from '../../src/domain/csv';
import { applyFilters, emptyFilters, filterOptions, formatHash, isFiltered, parseHash } from '../../src/domain/filters';
import { riskFromThreatState } from '../../src/domain/risk';
import { aggregate } from '../../src/domain/snapshots';
import { device } from './fixtures';

const devices = [
  device({ id: '1', company: 'Contoso', build: '26100.600' }),
  device({ id: '2', company: 'Contoso', build: '26100.500', manufacturer: 'Northwind' }),
  device({ id: '3', company: 'Müller & Söhne', build: '19045.900', featureVersion: '22H2 (Windows 10)' }),
];

describe('company resolution', () => {
  it.each([
    ['Contoso', 'Lager', 'Contoso', 'user'],
    ['  ', 'Lager', 'Lager', 'category'],
    [null, 'Unknown', 'Unbekannt', 'none'],
    [undefined, '', 'Unbekannt', 'none'],
  ] as const)('resolves %s / %s', (user, category, company, companySource) =>
    expect(resolveCompany(user, category)).toEqual({ company, companySource }),
  );
});

describe('filters', () => {
  it('combines values with OR and filters with AND', () => {
    expect(applyFilters(devices, { ...emptyFilters(), company: ['Contoso', 'Müller & Söhne'] })).toHaveLength(3);
    const filters = { ...emptyFilters(), company: ['Contoso'], manufacturer: ['Northwind'] };
    expect(applyFilters(devices, filters).map((item) => item.id)).toEqual(['2']);
    expect(isFiltered(filters)).toBe(true);
    expect(applyFilters(devices, emptyFilters())).toHaveLength(3);
  });

  it('counts options against the other filters and keeps selected values', () => {
    const filters = { ...emptyFilters(), company: ['Fremd'], version: ['24H2 (Windows 11)'] };
    expect(filterOptions(devices, filters, 'company')).toEqual([['Contoso', 2], ['Fremd', 0]]);
    expect(filterOptions(devices, emptyFilters(), 'build').map(([value]) => value)).toEqual([
      '26100.600',
      '26100.500',
      '19045.900',
    ]);
  });

  it('round-trips through the URL fragment', () => {
    const filters = { ...emptyFilters(), company: ['Müller & Söhne', 'A=B?#'], build: ['26100.600'] };
    expect(parseHash(formatHash('devices', filters))).toEqual({ view: 'devices', filters });
  });

  it('falls back to the overview for unknown routes', () => {
    expect(parseHash('#/nope?foo=1')).toEqual({ view: 'overview', filters: emptyFilters() });
    expect(parseHash('')).toEqual({ view: 'overview', filters: emptyFilters() });
    expect(formatHash('overview', emptyFilters())).toBe('#/overview');
  });
});

describe('csv', () => {
  it('escapes separators, quotes and formulas', () => {
    expect(toCsv([['=1+1', 'a;b', 'say "hi"', null, 5]])).toBe('\uFEFF\'=1+1;"a;b";"say ""hi""";;5\r\n');
  });
});

describe('risk', () => {
  it.each([
    ['compromised', 'high'],
    ['highSeverity', 'high'],
    ['secured', 'none'],
    ['activated', 'unknown'],
    ['misconfigured', 'unknown'],
    [undefined, 'unknown'],
  ] as const)('maps %s to %s', (state, level) => expect(riskFromThreatState(state)).toBe(level));
});

describe('snapshots', () => {
  it('aggregates without device or user data', () => {
    const rows = aggregate([...devices, device({ id: '4' })]);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.count).toBe(2);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(['build', 'company', 'count', 'featureVersion', 'level', 'manufacturer', 'stale', 'unsupported']);
  });
});
