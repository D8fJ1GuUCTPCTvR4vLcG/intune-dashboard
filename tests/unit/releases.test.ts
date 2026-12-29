import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReleasePage } from '../../scripts/lib/parse-releases.mjs';
import { formatVersion } from '../../scripts/version.mjs';
import type { ReleaseCatalog } from '../../src/domain/types';

const row = (...cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
const servicing = (kind: string, ...rows: string[]) =>
  `<table><tr><th>Version</th><th>Option</th><th>Date</th><th>${kind}</th><th>End</th><th>Update</th><th>Revised</th><th>Latest build</th></tr>${rows.join('')}</table>`;

const page = [
  servicing('End of updates: Home', row('24H2', 'GA', '2024-10-01', 'End of updates', '2027-10-12', '', '', '26100.30')),
  servicing(
    'Mainstream support end date',
    row('24H2', 'LTSC', '2024-10-01', 'End of updates', '2029-01-09', '', '', '26100.30'),
    row('21H2', 'LTSC', '2021-11-16', 'End of updates', '2032-01-13 (IoT Enterprise only)', '', '', '19044.10'),
  ),
  '<strong>Version 24H2 (OS build 26100)</strong><table id="historyTable_0">',
  row('Option', 'Type', 'Date', 'Build', 'KB'),
  row('GA', '2026-05 B', '2026-05-12', '26100.20', '<a href="#">KB9000020</a>'),
  row('GA', '2026-06 OOB', '2026-06-12', '26100.30', '<a href="#">KB9000030</a>'),
  row('GA', '', '2024-10-01', '26100.1', ''),
  '</table><strong>Version 21H2 (OS build 19044)</strong><table id="historyTable_1">',
  row('Option', 'Type', 'Date', 'Build', 'KB'),
  row('LTSC', '2026-05 B', '2026-05-12', '19044.10', 'KB9000010'),
  '</table><strong>Version 24H2 (OS build 26100)</strong><table id="HotpatchCalendar_Version24H2_2026">',
  row('Month', 'Update', 'Type', 'Date', 'Build', 'KB'),
  row('May', '2026.05 B', 'Baseline', '2026-05-12', '26100.20', 'KB9000020'),
  row('June', '2026.06 B', 'Hotpatch', '2026-06-09', '26100.25', 'KB9000025'),
  '</table>',
].join('');

describe('release page parser', () => {
  const [first, second] = parseReleasePage(page, 'Windows 11');

  it('reads history and hotpatch calendar in descending order', () => {
    expect(first?.releases).toEqual([
      { revision: 30, kb: 'KB9000030', date: '2026-06-12', month: '2026-06', type: 'OOB' },
      { revision: 25, kb: 'KB9000025', date: '2026-06-09', month: '2026-06', type: 'B', hotpatch: true },
      { revision: 20, kb: 'KB9000020', date: '2026-05-12', month: '2026-05', type: 'B' },
      { revision: 1, kb: null, date: '2024-10-01', month: '2024-10', type: null },
    ]);
  });

  it('separates the support end per edition', () => {
    expect(first?.support).toEqual({ consumer: 'ended', enterprise: '2027-10-12', ltsc: '2029-01-09', iotLtsc: '2029-01-09' });
    expect(second?.support).toEqual({ consumer: 'ended', enterprise: 'ended', ltsc: 'ended', iotLtsc: '2032-01-13' });
  });

  it('fails loudly when the page structure changes', () => {
    expect(() => parseReleasePage('<html></html>', 'Windows 11')).toThrow('no versions found');
  });
});

describe('committed release data', () => {
  const data = JSON.parse(readFileSync('public/data/windows-releases.json', 'utf8')) as ReleaseCatalog;
  it('covers current versions with plausible values', () => {
    expect(data.versions.map((item) => item.build)).toEqual(expect.arrayContaining([26100, 26200, 19045]));
    for (const { releases } of data.versions) {
      for (const item of releases) {
        expect(item.month).toMatch(/^20\d{2}-(0[1-9]|1[0-2])$/);
        expect(item.revision).toBeGreaterThan(0);
      }
    }
  });
});

describe('build version', () => {
  it('uses YYYY.MM.DD.Commit', () => expect(formatVersion(new Date(2026, 11, 9), 14)).toBe('2026.12.09.14'));
});
