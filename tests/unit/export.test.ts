import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportColumns, exportRows, toCsv, type ExportLabels } from '../../src/domain/export';
import { toXlsx } from '../../src/domain/xlsx';
import { device } from './fixtures';

const text = () => 'x';
const labels: ExportLabels = { level: text, risk: text, compliance: text, threat: text, edition: text, companySource: text, ownership: text };
const columns = exportColumns(labels, 'Testmandant');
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

describe('xlsx', () => {
  const files = unzipSync(toXlsx(rows, columns.map((column) => column.width), [['Suche', '=evil()']]));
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
});
