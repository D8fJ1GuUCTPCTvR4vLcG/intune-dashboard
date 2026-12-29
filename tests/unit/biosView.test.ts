import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/i18n/i18n';
import { assessBios, BIOS_STATUSES, type BiosReading } from '../../src/domain/bios';
import { biosMatches, biosOptions, filterBios, NO_MACHINE_TYPE, severityOf, sortBios } from '../../src/domain/biosView';
import { defaultState, isFiltered, noDrillDown, type ViewState } from '../../src/domain/view';
import { demoBiosCatalog, demoLenovo, isDemoLenovo, createDemoBiosReader } from '../../src/demo/bios';
import { device } from './fixtures';

const { compare } = createI18n('de');

const release = (family: string, severity: 1 | 2 | null, date: string) => ({ id: `${family}T50`, family, code: '50', number: null, date, severity });
const catalog = {
  generatedAt: '2026-06-30T00:00:00.000Z',
  sources: [],
  releases: [release('N9AE', 1, '2026-06-01'), release('N9BE', 2, '2026-06-20'), release('N9CE', null, '2026-05-01')],
  types: { '21ZA': { model: 'A', bios: [0] }, '21ZB': { model: 'B', bios: [1] }, '21ZC': { model: 'C', bios: [2] } },
};
const item = (name: string, model: string, reading: BiosReading | undefined, company = 'Contoso') =>
  assessBios(device({ id: name, name, model, company, manufacturer: 'LENOVO' }), reading, catalog);
const items = [
  item('current', '21ZA', { version: 'N9AET50W' }),
  item('noSeverity', '21ZC', { version: 'N9CET40W' }),
  item('recommended', '21ZB', { version: 'N9BET40W' }, 'Fabrikam'),
  item('critical', '21ZA', { version: 'N9AET40W' }),
  item('pending', '21ZA', undefined),
  item('failed', '21ZB', 'failed'),
  item('unknownModel', 'Modell', { version: 'N9AET40W' }),
  item('noData', '21ZA', { version: null }),
];
const state = (values: Partial<ViewState> = {}): ViewState => ({ ...defaultState('bios'), ...values });
const names = (list: readonly { device: { name: string } }[]) => list.map((entry) => entry.device.name);

describe('BIOS view', () => {
  it('shows outdated devices first, the most severe update on top', () => {
    expect(names(sortBios(items, state(), compare))).toEqual(['critical', 'recommended', 'noSeverity', 'noData', 'unknownModel', 'failed', 'pending', 'current']);
  });

  it('combines its filters with those of the other views', () => {
    expect(names(filterBios(items, state({ bios: ['outdated'], severity: ['critical', 'unknown'] })))).toEqual(['noSeverity', 'critical']);
    expect(names(filterBios(items, state({ bios: ['outdated'], company: ['Fabrikam'] })))).toEqual(['recommended']);
    expect(names(filterBios(items, state({ machine: [NO_MACHINE_TYPE] })))).toEqual(['unknownModel']);
    expect(names(filterBios(items, state({ q: 'modell:21zb' })))).toEqual(['recommended', 'failed']);
    expect(biosMatches(items, state({ machine: ['21ZB'] })).map(({ name }) => name)).toEqual(['recommended', 'failed']);
  });

  it('counts options without their own filter', () => {
    expect(new Map(biosOptions(items, state({ bios: ['outdated'], company: ['Contoso'] }), 'bios', compare)).get('outdated')).toBe(2);
    expect(new Map(biosOptions(items, state({ bios: ['outdated'] }), 'machine', compare))).toEqual(new Map([['21ZA', 1], ['21ZB', 1], ['21ZC', 1]]));
  });

  it('resets its filters with the others', () => {
    expect(isFiltered(state({ machine: ['21ZA'] }))).toBe(true);
    expect({ ...state({ machine: ['21ZA'], severity: ['critical'], bios: ['failed'] }), ...noDrillDown() }).toMatchObject({ machine: [], severity: [], bios: [] });
  });

  it('knows no severity without a latest version', () => {
    expect(severityOf({ latest: null })).toBeNull();
    expect(items.map(severityOf)).toEqual(['critical', 'unknown', 'recommended', 'critical', 'critical', 'recommended', null, 'critical']);
  });
});

describe('BIOS data of the demo', () => {
  it('covers every status and lets a retry succeed', async () => {
    const read = createDemoBiosReader();
    const { signal } = new AbortController();
    const demo = demoBiosCatalog(Date.parse('2026-06-30T12:00:00Z'));
    const indexes = Array.from({ length: 200 }, (_, index) => index).filter(isDemoLenovo);
    const readings = await Promise.all(indexes.map((index) => read(`demo-${index}`, signal).then((version): BiosReading => ({ version }), (): BiosReading => 'failed')));
    const results = indexes.map((index, position) => assessBios(device({ ...demoLenovo(index) }), readings[position], demo));
    expect(new Set(results.map(({ status }) => status))).toEqual(new Set(BIOS_STATUSES));
    expect(results.some(({ status, note }) => status === 'current' && note !== null)).toBe(true);
    const failed = indexes[readings.indexOf('failed')] ?? -1;
    await expect(read(`demo-${failed}`, signal)).resolves.not.toBeNull();
  });
});
