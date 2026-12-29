import { describe, expect, it } from 'vitest';
import { resolveCompany } from '../../src/domain/company';
import { aggregate } from '../../src/domain/snapshots';
import { device } from './fixtures';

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

describe('snapshots', () => {
  it('aggregates without device or user data', () => {
    const rows = aggregate([device({ id: '1' }), device({ id: '2', manufacturer: 'Northwind' }), device({ id: '3', build: '19045.900' }), device({ id: '4' })]);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.count).toBe(2);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(['build', 'company', 'count', 'featureVersion', 'level', 'manufacturer', 'stale', 'unsupported']);
  });
});
