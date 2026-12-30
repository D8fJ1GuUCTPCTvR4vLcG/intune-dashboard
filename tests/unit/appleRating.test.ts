import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appleClassOf, createAppleRater, latestFor, majorsOf, SECURITY_PAUSE_DAYS, versionKpis, versionOf } from '../../src/domain/appleRating';
import type { AppleCatalog } from '../../src/domain/appleVersions';
import { appleCatalog } from './appleCatalog';

const TODAY = '2026-12-30';
const catalog = appleCatalog();
const rate = createAppleRater(catalog, TODAY);
const iphone = (model: string, osVersion: string, os = 'iOS') => rate({ platform: 'ios', model, os, osVersion });
const mac = (model: string, osVersion: string) => rate({ platform: 'macos', model, os: 'macOS', osVersion });
/** With the product name that Intune reports for the device. */
const known = (productName: string, model: string, osVersion: string, platform: 'macos' | 'ios' = 'ios', os = 'iOS') => rate({ platform, model, os, osVersion, hardware: { productName } });
const notes = (rating: ReturnType<typeof rate>) => [rating.reason, ...rating.notes].map(([key]) => key.replace('appleNote.', ''));

describe('versionOf', () => {
  it.each([
    ['26.2 (25C1)', '26.2'],
    ['26.3.1 (a)', '26.3.1'],
    ['Version 15.1 (Build 24B83)', '15.1'],
    [' 18.7.2 ', '18.7.2'],
    ['26', '26'],
    ['', null],
    ['unknown', null],
    ['26.x', null],
  ])('reads "%s"', (text, version) => expect(versionOf(text)).toBe(version));
});

describe('appleClassOf', () => {
  it.each([
    ['macos', 'MacBook Pro', 'macOS', 'mac'],
    // Intune can report iPads with "iOS".
    ['ios', 'iPad (8th generation)', 'iOS', 'ipad'],
    ['ios', 'iPhone 13', 'iOS', 'iphone'],
    ['ios', '', 'iPadOS', 'ipad'],
    ['ios', '', 'iOS', null],
    ['ios', 'iPod touch', 'iOS', null],
  ] as const)('%s, model "%s", system "%s"', (platform, model, os, expected) => expect(appleClassOf({ platform, model, os })).toBe(expected));
});

describe('rating of Apple versions', () => {
  it('rates the newest version', () => {
    const rating = iphone('iPhone 13', '27.1');
    expect(rating).toMatchObject({ status: 'current', modelKnown: true, behindSince: null, behindDays: null, behind: 'none', installedDays: 16 });
    expect(notes(rating)).toEqual(['current']);
    expect(iphone('iPhone14,5', '27.1.0 (24B1)').status).toBe('current');
  });

  it('counts releases instead of numbers when Apple jumped from 18 to 26', () => {
    const rating = iphone('iPhone 13', '18.7.1');
    expect(rating).toMatchObject({ status: 'outdated', latestForModel: { version: '27.1' }, latestOfMajor: { version: '18.7.2' } });
    // The first newer version was 26.0, not the later update of version 18.
    expect(rating).toMatchObject({ behindSince: '2025-09-15', behindDays: 471, behind: 'over90' });
  });

  it('knows updates that only exist for older iPads', () => {
    expect(iphone('iPad (8th generation)', '26.2', 'iPadOS')).toMatchObject({ status: 'current', latestForModel: { version: '26.2' }, latestOverall: { version: '27.1' }, behind: 'none' });
    expect(notes(iphone('iPad (8th generation)', '26.2', 'iPadOS'))).toEqual(['currentForModel']);
    expect(iphone('iPad (8th generation)', '26.1')).toMatchObject({ status: 'outdated', behindSince: '2026-12-20', behindDays: 10, behind: 'upTo30' });
    // For all others, version 26 ends with 26.1.
    const newer = iphone('iPad (A16)', '26.1', 'iPadOS');
    expect(newer).toMatchObject({ status: 'outdated', latestOfMajor: { version: '26.1' }, latestForModel: { version: '27.1' }, behindSince: '2026-12-14' });
    expect(notes(newer)).toEqual(['needsMajor']);
    expect(notes(iphone('iPhone 13', '26.1'))).toEqual(['needsMajor']);
    expect(notes(iphone('iPhone 99', '26.1'))).toEqual(['classNeedsMajor', 'unknownModel']);
    // An iPhone cannot run a version that only exists for iPads.
    expect(notes(iphone('iPhone 13', '26.2'))).toEqual(['newerThanData']);
  });

  it('rates an older major version that still receives security updates', () => {
    const rating = mac('Mac mini (2024)', '26.2 (25C1)');
    // Version 27.0 is older than 26.2, so that the delay starts with 27.1.
    expect(rating).toMatchObject({ status: 'latestOfMajor', latestForModel: { version: '27.1' }, latestOfMajor: { version: '26.2' }, behindSince: '2026-12-14', behindDays: 16 });
    expect(mac('Mac mini (2024)', '26.1').status).toBe('outdated');
    expect(mac('Mac mini (2018)', '26.2')).toMatchObject({ status: 'current', behind: 'none' });
    expect(mac('Macmini8,1', '26.1')).toMatchObject({ status: 'outdated', behindSince: '2026-12-01', behindDays: 29 });
  });

  it('estimates the end of security updates', () => {
    const rating = mac('Mac mini (2018)', '15.2');
    expect(rating).toMatchObject({ status: 'unsupported', lastSecurity: '2026-03-01', latestForModel: { version: '26.2' }, behindDays: 90, behind: 'upTo90' });
    expect(rating.reason).toEqual(['appleNote.unsupported', { major: '15', date: new Date('2026-03-01'), days: SECURITY_PAUSE_DAYS }]);
    // This also applies if the model can run nothing newer.
    const last = iphone('iPhone X', '16.7');
    expect([last.status, last.behind, ...notes(last)]).toEqual(['unsupported', 'none', 'unsupported', 'noNewerForModel']);
  });

  it('changes the estimate as soon as an update appears', () => {
    const update = { version: '15.3', date: '2026-12-29', cve: '2026-12-29' };
    const later = createAppleRater({ ...catalog, releases: { ...catalog.releases, mac: [...catalog.releases.mac.slice(0, 5), update, ...catalog.releases.mac.slice(5)] } }, TODAY);
    expect(later({ platform: 'macos', model: 'Mac mini (2018)', os: 'macOS', osVersion: '15.2' }).status).toBe('outdated');
    expect(later({ platform: 'macos', model: 'Mac mini (2018)', os: 'macOS', osVersion: '15.3' }).status).toBe('latestOfMajor');
  });

  it('needs a newer security update elsewhere and 180 days of data', () => {
    const at = (generatedAt: string, mac = catalog.releases.mac) => majorsOf({ ...catalog, generatedAt, releases: { ...catalog.releases, mac } }, 'mac').find(({ major }) => major === 15);
    expect(at('2026-08-28T00:00:00Z')?.receives).toBe(true);
    expect(at('2026-08-29T00:00:00Z')?.receives).toBe(false);
    // No version received security updates in the meantime.
    expect(at('2026-12-30T00:00:00Z', catalog.releases.mac.map((release) => ({ ...release, cve: release.version === '15.2' ? release.cve : null })))?.receives).toBe(true);
    // The rating uses the date of the data, so that old data makes no version abandoned.
    const old = createAppleRater({ ...catalog, generatedAt: '2026-08-01T00:00:00Z' }, TODAY);
    expect(old({ platform: 'macos', model: 'Mac mini (2018)', os: 'macOS', osVersion: '15.2' }).status).not.toBe('unsupported');
  });

  it('counts only releases with CVE entries as security updates', () => {
    expect(majorsOf(catalog, 'iphone').map(({ major, lastSecurity, receives }) => [major, lastSecurity, receives])).toEqual([
      [27, '2026-12-14', true],
      [26, '2026-10-01', true],
      [18, '2026-09-20', true],
      [16, '2025-03-31', false],
    ]);
  });

  it('claims nothing about unknown models', () => {
    const rating = mac('MacBook Pro', '26.2');
    expect(rating).toMatchObject({ status: 'latestOfMajor', modelKnown: false, latestForModel: null, latestOverall: { version: '27.1' }, behindSince: null, behind: 'unknown' });
    expect(notes(rating)).toEqual(['latestOfMajorUnknown', 'unknownModel']);
    expect(latestFor(rating)?.version).toBe('27.1');
    expect(mac('MacBook Pro', '26.1')).toMatchObject({ status: 'outdated', behindSince: '2026-12-01', behindDays: 29 });
    expect(mac('MacBook Pro', '27.1')).toMatchObject({ status: 'current', behind: 'none' });
    expect(iphone('iPhone', '27')).toMatchObject({ status: 'outdated', modelKnown: false });
  });

  it('takes a name for a family if the first generation cannot run the version', () => {
    expect(iphone('iPad Air', '27.1')).toMatchObject({ status: 'current', modelKnown: false });
    expect(iphone('iPad Air', '16.7')).toMatchObject({ modelKnown: true });
  });

  it('rates a missing version by its neighbours', () => {
    const rating = mac('Mac mini (2018)', '26.1.5');
    expect(rating).toMatchObject({ status: 'outdated', installed: null, installedDays: null, behindSince: '2026-12-01' });
    expect(notes(rating)).toEqual(['outdated', 'versionMissing']);
  });

  it.each([
    ['', 'noVersion'],
    ['27.2', 'newerThanData'],
    ['28', 'newerThanData'],
    ['26.9', 'newerThanData'],
    ['20', 'newerThanData'],
    ['11.4', 'olderThanData'],
  ])('does not assess version "%s"', (version, reason) => {
    const rating = iphone('iPhone 13', version);
    expect([rating.status, rating.behind, ...notes(rating)]).toEqual(['notAssessable', 'unknown', reason]);
  });

  it('does not assess a device of an unknown class', () => expect(notes(iphone('', '26.1'))).toEqual(['noClass']));

  it('never names a latest version below the installed one', () => {
    // The data lists 16.7.1 for no model at all, but this device runs it.
    expect(iphone('iPhone X', '16.7.1')).toMatchObject({ latestForModel: { version: '16.7.1' }, latestOfMajor: { version: '16.7.1' }, behind: 'none' });
  });

  it('counts devices by status', () => {
    const ratings = [iphone('iPhone 13', '27.1'), iphone('iPhone 13', '18.7.1'), iphone('iPhone X', '16.7'), iphone('iPhone 13', ''), mac('MacBook Pro', '26.2'), null, undefined];
    expect(versionKpis(ratings)).toEqual({ assessable: 4, longBehind: 1, status: { unsupported: 1, outdated: 1, latestOfMajor: 1, current: 1, notAssessable: 1 } });
  });
});

describe('match of the model', () => {
  it('finds the model of a family by its product name', () => {
    expect(mac('MacBook Pro', '26.2')).toMatchObject({ modelKnown: false, match: { by: 'none', marketingName: null, contradiction: false } });
    const rating = known('MacBookPro18,3', 'MacBook Pro', '26.2', 'macos', 'macOS');
    expect(rating).toMatchObject({ status: 'latestOfMajor', modelKnown: true, latestForModel: { version: '27.1' }, match: { by: 'productName', marketingName: 'MacBook Pro (14-inch, 2021)', contradiction: false } });
    expect(notes(rating)).toEqual(['latestOfMajor']);
  });

  it('prefers the product name to an ambiguous model', () => {
    // By its name alone, this would be the first iPad Air, which stopped at version 16.
    expect(iphone('iPad Air', '16.7')).toMatchObject({ latestForModel: { version: '16.7' }, match: { by: 'model' } });
    expect(known('iPad14,8', 'iPad Air', '16.7')).toMatchObject({ latestForModel: { version: '27.1' }, match: { by: 'productName', marketingName: 'iPad Air 11-inch (M2)', contradiction: false } });
    expect(known('iPad14,8', 'iPad Air', '27.1')).toMatchObject({ status: 'current', modelKnown: true });
  });

  it('tells an iPhone from an iPad', () => {
    expect(appleClassOf({ platform: 'ios', model: '', os: 'iOS', hardware: { productName: 'iPad15,7' } })).toBe('ipad');
    expect(known('iPad15,7', '', '27.1')).toMatchObject({ item: 'ipad', modelKnown: true });
    // Even if the data does not contain it.
    expect(known('iPad99,1', '', '27.1')).toMatchObject({ item: 'ipad', modelKnown: false, status: 'current' });
    expect(known('iPod9,1', '', '16.7')).toMatchObject({ item: null, match: { by: 'none' } });
  });

  it.each([
    ['iPad15,7', 'iPhone 13', true],
    ['iPhone99,1', 'iPad (A16)', true],
    ['iPhone11,8', 'iPhone 13', true],
    ['iPad15,7', 'iPad Air', true],
    ['iPad15,7', 'iPad', false],
    ['iPad15,7', 'iPad (A16)', false],
    ['iPad15,7', 'ipad15,7', false],
    ['iPhone14,5', 'Unheard of', false],
    ['iPhone14,5', '', false],
    ['iPhone99,1', 'iPhone 13', false],
  ])('product name %s and model "%s": contradiction %s', (productName, model, contradiction) => expect(known(productName, model, '27.1').match.contradiction).toBe(contradiction));

  it('uses the product name if it contradicts the model', () => {
    expect(known('iPhone11,8', 'iPhone 13', '18.7.2')).toMatchObject({ status: 'current', latestForModel: { version: '18.7.2' }, match: { by: 'productName', marketingName: 'iPhone XR' } });
    expect(known('Mac16,10', 'MacBook Pro', '27.1', 'macos', 'macOS').match).toMatchObject({ by: 'productName', contradiction: true });
  });

  it('falls back to the model if the product name is missing or unknown', () => {
    expect(known('iPhone99,1', 'iPhone 13', '27.1').match).toEqual({ by: 'model', marketingName: null, contradiction: false });
    expect(known('', 'iPhone 13', '27.1').match.by).toBe('model');
    expect(rate({ platform: 'ios', model: 'iPhone 13', os: 'iOS', osVersion: '27.1', hardware: 'failed' })).toEqual(iphone('iPhone 13', '27.1'));
    expect(known('iPhone99,1', 'iPhone', '27').match.by).toBe('none');
    expect(known('', '', '27').match.by).toBe('none');
    // A device of another class cannot be the one that Intune lists here.
    expect(known('iPhone14,5', 'MacBook Pro', '26.2', 'macos', 'macOS')).toMatchObject({ item: 'mac', modelKnown: false });
  });

  it('knows the model of a device whose version cannot be assessed', () => {
    expect(known('iPhone14,5', 'iPhone', '')).toMatchObject({ status: 'notAssessable', match: { by: 'productName' } });
    expect(known('iPhone14,5', 'iPhone', '28')).toMatchObject({ status: 'notAssessable', match: { by: 'productName' } });
    // The name of a family stays ambiguous.
    expect(iphone('iPad Air', '28')).toMatchObject({ status: 'notAssessable', match: { by: 'none' } });
  });
});

describe('committed Apple release data', () => {
  const real = JSON.parse(readFileSync('public/data/apple-releases.json', 'utf8')) as AppleCatalog;

  it('rates the newest version of every model', () => {
    const rateReal = createAppleRater(real, real.generatedAt.slice(0, 10));
    for (const [id, { name }] of Object.entries(real.models)) {
      const platform = id.startsWith('iP') ? 'ios' : 'macos';
      const newest = rateReal({ platform, model: id, os: '', osVersion: '99' }).latestOverall;
      expect(newest).not.toBeNull();
      // Name and identifier lead to the same model.
      const byName = rateReal({ platform, model: name, os: '', osVersion: String(real.models[id]?.max === 10.15 ? '10.15.7' : real.models[id]?.max) });
      expect([name, byName.modelKnown]).toEqual([name, true]);
      const version = byName.latestForModel?.version ?? '';
      expect([name, ['current', 'unsupported'].includes(rateReal({ platform, model: name, os: '', osVersion: version }).status)]).toEqual([name, true]);
    }
  });
});
