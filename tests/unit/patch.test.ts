import { describe, expect, it } from 'vitest';
import { formatBuild, parseBuild } from '../../src/domain/build';
import { resolveEdition } from '../../src/domain/edition';
import { createPatchEvaluator, latestPatchMonth, levelFromMonths, osFamilyOf } from '../../src/domain/patch';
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
    expect(evaluate('10.0.99999.1', 'enterprise').featureVersion).toBe('');
  });

  it('does not derive a KB for revisions newer than the catalog', () => {
    expect(evaluate('10.0.26100.700', 'enterprise')).toMatchObject({ level: 'current', release: null });
  });

  it('keeps support separate from the patch level and respects the edition', () => {
    expect(evaluate('10.0.26100.600', 'consumer')).toMatchObject({ level: 'current', supported: false, supportEnd: '2026-05-31' });
    expect(evaluate('10.0.26100.600', 'ltsc')).toMatchObject({ level: 'current', supported: true, supportEnd: '2029-10-09' });
    const unknown = evaluate('10.0.26100.600', 'unknown');
    expect(unknown).toMatchObject({ level: 'current', supported: null, supportEnd: null });
    expect(unknown.note).toEqual(['patchNote.editionUnknown']);
    // The channel does not exist for this version.
    expect(evaluate('10.0.19045.900', 'ltsc').supported).toBe(false);
  });

  it('counts the last supported day as supported', () => {
    expect(createPatchEvaluator(catalog, '2026-05-31')('10.0.26100.500', 'consumer').supported).toBe(true);
  });

  it('counts months behind', () => {
    const months = (os: string) => evaluate(os, 'enterprise').monthsBehind;
    expect(['10.0.26100.600', '10.0.26100.500', '10.0.26100.400', '10.0.26100.555'].map(months)).toEqual([0, 1, 2, null]);
    expect([-1, 0, 1, 2, 3, 12].map(levelFromMonths)).toEqual(['current', 'current', 'behind1', 'behind2', 'behind3plus', 'behind3plus']);
  });

  it('names the newest required update and ignores hotpatches and previews', () => {
    expect(evaluate('10.0.26100.400', 'enterprise')).toMatchObject({ latestBuild: '26100.610', latestKb: 'KB9000610' });
  });

  it('explains a newer update of the current month and unknown builds', () => {
    expect(evaluate('10.0.26100.600', 'enterprise').note).toEqual(['patchNote.newerUpdate', { kb: 'KB9000610', date: new Date('2026-06-12'), revision: '610' }]);
    expect(['10.0.26100.610', 'x', '10.0.99999.1', '10.0.26100.0', '10.0.26100.555', '10.0.26100.700'].map((os) => evaluate(os, 'enterprise').note?.[0])).toEqual([
      undefined, 'patchNote.noOsVersion', 'patchNote.unknownBuild', 'patchNote.noRevision', 'patchNote.unknownRevision', 'patchNote.newerThanReleases',
    ]);
  });

  it('points out ESU updates on ended versions', () => {
    expect(evaluate('10.0.19045.900', 'enterprise')).toMatchObject({ level: 'current', supported: false });
    expect(evaluate('10.0.19045.900', 'enterprise').note).toEqual(['patchNote.esuLikely']);
    expect(evaluate('10.0.19045.800', 'enterprise')).toMatchObject({ level: 'behind3plus', monthsBehind: 8 });
    expect(evaluate('10.0.19045.800', 'enterprise').note).toEqual(['patchNote.ended']);
  });

  it('measures versions without further updates against the newest Patch Tuesday, and never guesses', () => {
    const ended = { product: 'Windows 11', version: '23H2', build: 22631, support: { consumer: 'ended', enterprise: 'ended', ltsc: null, iotLtsc: null } };
    const releases = [{ revision: 70, kb: 'KB3', date: '2026-02-10', month: '2026-02', type: 'B' }];
    const run = createPatchEvaluator({ ...catalog, versions: [...catalog.versions, { ...ended, releases }] }, '2026-06-30');
    expect(run('10.0.22631.70', 'enterprise')).toMatchObject({ level: 'behind3plus', monthsBehind: 4, supported: false });
    expect(run('10.0.22631.60', 'enterprise').level).toBe('unknown');
    expect(run('10.0.22631.80', 'enterprise').level).toBe('unknown');
  });

  it('rolls over to a new month only on release day', () => {
    expect(latestPatchMonth(catalog, '2026-06-08')).toBe('2026-05');
    expect(latestPatchMonth(catalog, '2026-06-09')).toBe('2026-06');
    expect(createPatchEvaluator(catalog, '2026-06-08')('10.0.26100.500', 'enterprise').level).toBe('current');
  });

  it('derives the Windows family from the build', () => {
    expect([22000, 26100, 19045, 9600, undefined].map(osFamilyOf)).toEqual(['Windows 11', 'Windows 11', 'Windows 10', 'other', 'other']);
    expect(evaluate('10.0.26120.5000', 'enterprise')).toMatchObject({ osFamily: 'Windows 11', level: 'unknown', featureVersion: '' });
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
