import { describe, expect, it } from 'vitest';
import { groupTenantApps } from '../../src/domain/apps';
import { filterApps, newestShare, publisherOptions, sortApps } from '../../src/domain/appsView';
import { defaultState, filterKey, formatHash, parseHash, type ViewState } from '../../src/domain/view';
import { createI18n } from '../../src/i18n/i18n';

const { compare } = createI18n('en', 'en-US');
const { apps } = groupTenantApps(
  [
    ['Reader', '1.9', 'Contoso', 6],
    ['Reader', '1.10', 'Contoso', 2],
    ['Viewer (x64)', '24.1', 'CONTOSO', 9],
    ['Backup', '3 beta', 'Fabrikam', 1],
    ['Backup', '3.1', 'Fabrikam', 4],
    ['Tool', null, null, 3],
  ].map(([displayName, version, publisher, deviceCount], index) => ({ id: String(index), displayName, version, publisher, deviceCount, platform: 'windows' }) as never),
);
const state = (values: Partial<ViewState> = {}): ViewState => ({ ...defaultState('apps'), ...values });
const names = (values: Partial<ViewState>) => filterApps(apps, state(values)).map((app) => app.name);
const order = (sort: ViewState['sort'], descending = false) => sortApps(apps, { sort, descending }, compare).map((app) => app.name.charAt(0)).join('');

describe('filters of the apps view', () => {
  it('searches name, publisher and version', () => {
    expect(names({ app: 'contoso 1.10' })).toEqual(['Reader']);
    expect(names({ app: 'contoso -viewer' })).toEqual(['Reader']);
    expect(names({ app: '"viewer (x"' })).toEqual(['Viewer (x64)']);
    // Names of device fields have no meaning here.
    expect(names({ app: 'user:reader' })).toEqual([]);
  });

  it('filters by publisher, missing publisher and several versions', () => {
    expect(names({ publisher: ['contoso'] })).toEqual(['Reader', 'Viewer (x64)']);
    expect(names({ publisher: ['', 'Fabrikam'] })).toEqual(['Backup', 'Tool']);
    expect(names({ several: true })).toEqual(['Reader', 'Backup']);
  });

  it('offers each publisher once, with the number of apps that match the other filters', () => {
    expect(publisherOptions(apps, state(), compare)).toEqual([['Contoso', 2], ['Fabrikam', 1], ['', 1]]);
    expect(publisherOptions(apps, state({ several: true, publisher: ['Contoso'] }), compare)).toEqual([['Contoso', 1], ['Fabrikam', 1]]);
  });
});

describe('sorting of apps', () => {
  it('keeps values that cannot be determined last', () => {
    expect(order('app')).toBe('BRTV');
    expect(order('installations', true)).toBe('VRBT');
    expect(order('share', true)).toBe('VRBT');
    expect(order('newest')).toBe('RVBT');
    expect(order('publisher', true)).toBe('BRVT');
    expect(order('versions', true)).toBe('BRVT');
  });

  it('relates the newest version to all installations', () => {
    expect(apps.map(newestShare)).toEqual([0.25, 1, null, null]);
  });
});

describe('URL of the apps view', () => {
  it('restores filters, search and order', () => {
    const full = state({ company: ['Contoso'], q: 'user:anna', publisher: ['', 'A & B, Inc.'], app: 'reader "x y"', several: true, sort: 'share', descending: false, page: 2, size: 100 });
    expect(parseHash(formatHash('apps', full))).toEqual({ view: 'apps', section: null, state: full });
    expect(formatHash('apps', state())).toBe('#/apps');
  });

  it('keeps them to this view and the order of other tables out of it', () => {
    const full = state({ company: ['Contoso'], publisher: ['X'], app: 'reader', several: true });
    expect(formatHash('overview', full)).toBe('#/overview?company=Contoso');
    expect(formatHash('bios', full)).toBe('#/bios?company=Contoso');
    expect(parseHash('#/overview?publisher=X&app=reader&several=1&sort=share').state).toEqual(defaultState());
    expect(parseHash('#/apps?sort=risk&bios=outdated&several=yes').state).toEqual(defaultState('apps'));
  });

  it('treats app filters like the other filters', () => {
    expect(filterKey('apps', state({ app: 'x', page: 3, sort: 'app' }))).toBe('#/apps?app=x');
  });
});
