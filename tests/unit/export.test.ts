import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DeviceBios } from '../../src/domain/bios';
import { groupTenantApps } from '../../src/domain/apps';
import { appDeviceExportColumns, appExportColumns, basisOf, biosExportColumns, exportColumns, exportRows, toCsv, type ExportLabels } from '../../src/domain/export';
import { createI18n } from '../../src/i18n/i18n';
import { toXlsx } from '../../src/domain/xlsx';
import { device } from './fixtures';

const text = () => 'x';
const labels: ExportLabels = { known: (value) => value || 'Unbekannt', os: text, version: text, level: text, risk: text, compliance: text, threat: text, edition: text, companySource: text, ownership: text };
const columns = exportColumns(createI18n('de'), labels, 'Testmandant');
const rows = exportRows([device({ name: '=HYPERLINK("http://test.example")', user: 'Müller; "Anna"', company: '+1', model: 'A & <B>\u0001' }), device({ latestKb: null })], columns);

describe('csv', () => {
  it('quotes separators and quotes, and neutralizes formulas', () => {
    expect(toCsv([['=1+1', 'a;b', 'c,d', 'say "hi"', null, -5]], ';')).toBe('\uFEFF\'=1+1;"a;b";c,d;"say ""hi""";;-5\r\n');
    expect(toCsv([['a;b', 'c,d', '@x', '-1', '\tx']], ',')).toBe("\uFEFFa;b,\"c,d\",'@x,'-1,'\tx\r\n");
  });

  it('writes one line per device below the header', () => {
    const lines = toCsv(rows, ';').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^\uFEFF?Gerät;Firma;Quelle der Firma;Mandant;/);
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://test.example"")";'+1;x;Testmandant;`);
    expect(new Set(columns.map((column) => column.header)).size).toBe(columns.length);
  });
});

describe('BIOS export', () => {
  it('contains the comparison and neutralizes formulas', () => {
    const latest = { id: 'N9AET58', family: 'N9AE', code: '58', number: '1.58', date: '2026-06-01', severity: 1 as const };
    const item: DeviceBios = {
      device: device({ name: '=1+1' }), machineType: '21ZA', modelName: 'ThinkPad Test', installed: '@N9AET50W', latest, status: 'outdated', pending: false, note: ['biosNote.noVersion'],
    };
    const biosColumns = biosExportColumns(createI18n('de'), { known: (value) => value, status: () => 'Veraltet', severity: () => 'Kritisch', supportUrl: () => 'https://support.example' }, null, '2026-06-30');
    const [header = [], line = []] = exportRows([item], biosColumns);
    const value = (name: string) => line[header.indexOf(name)];
    expect(value('Neuestes BIOS')).toBe('1.58 (N9AET58)');
    expect(value('Tage seit Veröffentlichung')).toBe(29);
    expect(value('BIOS-Status')).toBe('Veraltet');
    expect(value('Hinweis')).toBe('Intune kennt die BIOS-Version dieses Geräts nicht.');
    expect(new Set(header).size).toBe(header.length);
    const csv = toCsv([header, line], ';');
    expect(csv).toContain("'=1+1;");
    expect(csv).toContain(";'@N9AET50W;");
  });
});

describe('app export', () => {
  const { apps } = groupTenantApps([
    { id: '1', displayName: '=cmd()', version: '1.10', publisher: null, platform: 'windows', deviceCount: 3 },
    { id: '2', displayName: '=cmd()', version: null, publisher: '', platform: 'windows', deviceCount: 1 },
  ]);
  const versions = apps.flatMap((app) => app.versions.map((version) => ({ app, version })));

  it('writes one row per app version in both languages', () => {
    const lines = (language: 'de' | 'en') => {
      const i18n = createI18n(language);
      const specified = (value: string) => value || i18n.t('value.notSpecified');
      return toCsv(exportRows(versions, appExportColumns(i18n, specified, basisOf(i18n, null))), ';').trim().split('\r\n');
    };
    expect(lines('de')).toEqual(['App;Herausgeber;Version;Anzahl Geräte;Datenbasis', "'=cmd();Nicht angegeben;1.10;3;Gesamter Mandant", "'=cmd();Nicht angegeben;Nicht angegeben;1;Gesamter Mandant"]);
    expect(lines('en')).toEqual(['App;Publisher;Version;Number of devices;Data basis', "'=cmd();Not specified;1.10;3;Entire tenant", "'=cmd();Not specified;Not specified;1;Entire tenant"]);
  });

  it('states the selection and whether it is complete', () => {
    const [de, en] = [createI18n('de'), createI18n('en')];
    expect(basisOf(de, { selected: 5, evaluated: 4, failed: 1, empty: 0 })).toBe('Nur ausgewählte Geräte (4 von 5 ausgewertet)');
    expect(basisOf(en, { selected: 5, evaluated: 5, failed: 0, empty: 1 })).toBe('Selected devices only (5 of 5 evaluated)');
    expect(basisOf(en, { selected: 5, evaluated: 3, failed: 1, empty: 0 })).toBe('Preliminary, selected devices only (3 of 5 evaluated)');
  });

  it('keeps devices that are not in the device list', () => {
    const list = [{ id: 'd1', name: 'DEMO-1', device: device({ user: '@evil' }) }, { id: 'd2', name: '-2', device: null }];
    const [header = [], known = [], unknown = []] = exportRows(list, appDeviceExportColumns(createI18n('en'), { known: (value) => value || 'Unknown', version: () => 'Windows 11 24H2' }, { name: 'App', publisher: 'Contoso', version: '1.0' }, 'Entire tenant'));
    const value = (row: typeof known, name: string) => row[header.indexOf(name)];
    expect([value(known, 'Company'), value(known, 'Windows version'), value(known, 'App'), value(known, 'Version'), value(known, 'Note')]).toEqual(['Contoso', 'Windows 11 24H2', 'App', '1.0', null]);
    expect([value(unknown, 'Device'), value(unknown, 'Company'), value(unknown, 'Note'), value(unknown, 'Data basis')]).toEqual(['-2', null, 'Not in the device list', 'Entire tenant']);
    expect(toCsv([known, unknown], ',')).toContain("'@evil");
    expect(new Set(header).size).toBe(header.length);
  });
});

describe('xlsx', () => {
  const files = unzipSync(toXlsx(rows, columns.map((column) => column.width), [['Suche', '=evil()']], { table: "A'B & C", about: 'Über diesen Export' }));
  const read = (name: string) => strFromU8(files[name] ?? new Uint8Array());

  it('contains every part of a workbook', () => {
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]);
  });

  it('neutralizes formulas, escapes markup and keeps numbers as numbers', () => {
    const sheet = read('xl/worksheets/sheet1.xml');
    expect(sheet).toContain("'=HYPERLINK(&quot;http://test.example&quot;)");
    expect(sheet).toContain("'+1</t>");
    expect(sheet).toContain('A &amp; &lt;B&gt;</t>');
    expect(sheet).toContain('<c r="L2"><v>0</v></c>');
    expect(sheet).toContain('<autoFilter ref="A1:AE3"/>');
    expect(sheet).not.toContain('<f>');
    expect(read('xl/worksheets/sheet2.xml')).toContain("'=evil()");
  });

  it('escapes the names of the sheets', () => {
    const workbook = read('xl/workbook.xml');
    expect(workbook).toContain(`<sheet name="A'B &amp; C"`);
    expect(workbook).toContain("'A''B &amp; C'!$A$1:$AE$3");
  });
});
