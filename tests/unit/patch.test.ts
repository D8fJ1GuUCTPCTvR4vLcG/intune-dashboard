import { describe, expect, it } from 'vitest';
import { formatBuild, parseBuild } from '../../src/domain/build';
import { resolveEdition } from '../../src/domain/edition';
import { createPatchEvaluator } from '../../src/domain/patch';
import { catalog } from './fixtures';

describe('parseBuild', () => {
  it.each([
    ['10.0.26100.4652', { build: 26100, revision: 4652 }],
    ['26100.4652', { build: 26100, revision: 4652 }],
    [' 10.0.22631.0 ', { build: 22631, revision: null }],
    ['10.0.19045', { build: 19045, revision: null }],
  ])('parses %s', (input, expected) => expect(parseBuild(input)).toEqual(expected));

  it.each(['', 'unknown', '14.2', '10.0', '10.0.26100.abc', null, undefined])('rejects %s', (input) =>
    expect(parseBuild(input)).toBeNull(),
  );

  it('omits an unknown revision', () => {
    expect(formatBuild({ build: 26100, revision: null })).toBe('26100');
    expect(formatBuild({ build: 26100, revision: 7 })).toBe('26100.7');
  });
});

describe('resolveEdition', () => {
  it.each([
    [48, 'consumer'],
    [4, 'enterprise'],
    [125, 'ltsc'],
    [191, 'iotLtsc'],
    [0, 'unknown'],
    [9999, 'unknown'],
    [undefined, 'unknown'],
  ] as const)('maps SKU %s to %s', (sku, edition) => expect(resolveEdition(sku)).toBe(edition));
});

describe('patch level', () => {
  const evaluate = createPatchEvaluator(catalog, '2026-06-30');

  it.each([
    ['10.0.26100.610', 'current', 'KB9000610'],
    ['10.0.26100.600', 'current', 'KB9000600'],
    ['10.0.26100.650', 'current', 'KB9000650'],
    ['10.0.26100.590', 'current', 'KB9000590'],
    ['10.0.26100.500', 'behind1', 'KB9000500'],
    ['10.0.26100.400', 'behind2', 'KB9000400'],
    ['10.0.26100.555', 'unknown', undefined],
    ['10.0.26100.0', 'unknown', undefined],
    ['10.0.99999.1', 'unknown', undefined],
    ['invalid', 'unknown', undefined],
  ])('rates %s as %s', (os, level, kb) => {
    const state = evaluate(os, 'enterprise');
    expect(state.level).toBe(level);
    expect(state.release?.kb).toBe(kb);
  });

  it('maps the build to its feature version', () => {
    expect(evaluate('10.0.26100.600', 'enterprise').featureVersion).toBe('24H2 (Windows 11)');
    expect(evaluate('10.0.19045.900', 'enterprise').featureVersion).toBe('22H2 (Windows 10)');
    expect(evaluate('10.0.99999.1', 'enterprise').featureVersion).toBe('Unbekannt');
  });

  it('does not derive a KB for revisions newer than the catalog', () => {
    expect(evaluate('10.0.26100.700', 'enterprise')).toMatchObject({ level: 'current', release: null });
  });

  it('respects the edition when support ended', () => {
    expect(evaluate('10.0.26100.600', 'consumer').level).toBe('unsupported');
    expect(evaluate('10.0.26100.600', 'ltsc').level).toBe('current');
    const unknown = evaluate('10.0.26100.600', 'unknown');
    expect(unknown.level).toBe('current');
    expect(unknown.note).toContain('Edition unbekannt');
  });

  it('counts the last supported day as supported', () => {
    expect(createPatchEvaluator(catalog, '2026-05-31')('10.0.26100.600', 'consumer').level).toBe('current');
  });

  it('keeps ended versions unsupported and points out ESU updates', () => {
    expect(evaluate('10.0.19045.900', 'unknown').level).toBe('unsupported');
    expect(evaluate('10.0.19045.900', 'enterprise').note).toContain('ESU');
    expect(evaluate('10.0.19045.800', 'enterprise').note).not.toContain('ESU');
  });

  it('reports unknown without release data', () => {
    expect(createPatchEvaluator(null, '2026-06-30')('10.0.26100.600', 'enterprise').level).toBe('unknown');
  });

  it('compares months across a year boundary', () => {
    const base = catalog.versions[0];
    if (!base) throw new Error('fixture');
    const releases = [
      { revision: 20, kb: 'KB1', date: '2027-01-12', month: '2027-01', type: 'B' },
      { revision: 10, kb: 'KB2', date: '2026-12-08', month: '2026-12', type: 'B' },
    ];
    const run = createPatchEvaluator({ ...catalog, versions: [{ ...base, releases }] }, '2027-01-15');
    expect(run('10.0.26100.10', 'enterprise').level).toBe('behind1');
  });
});
