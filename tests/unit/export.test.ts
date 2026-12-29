import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DeviceBios } from '../../src/domain/bios';
import { biosExportColumns, exportColumns, exportRows, toCsv, type ExportLabels } from '../../src/domain/export';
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
