// Minimal Excel writer: two sheets, a bold and frozen header row, and an automatic filter.
// All texts are stored as inline strings, never as formulas.
import { strToU8, zipSync } from 'fflate';
import { neutralize } from './csv';
import type { Cell } from './export';

const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const escapeXml = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex -- these characters are not allowed in XML 1.0
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function columnName(index: number): string {
  let name = '';
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

function sheet(rows: readonly Cell[][], widths: number[], table: boolean): string {
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  const body = rows
    .map((row, rowIndex) => {
      const style = table && rowIndex === 0 ? ' s="1"' : '';
      const cells = row.map((value, index) => {
        if (value === null || value === '') return '';
        const reference = `${columnName(index)}${rowIndex + 1}`;
        return typeof value === 'number'
          ? `<c r="${reference}"${style}><v>${value}</v></c>`
          : `<c r="${reference}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(neutralize(value))}</t></is></c>`;
      });
      return `<row r="${rowIndex + 1}">${cells.join('')}</row>`;
    })
    .join('');
  const view = table ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
  const filter = table ? `<autoFilter ref="A1:${columnName(widths.length - 1)}${rows.length}"/>` : '';
  return `${HEADER}<worksheet xmlns="${MAIN}">${view}<cols>${columns}</cols><sheetData>${body}</sheetData>${filter}</worksheet>`;
}

/** Excel allows at most 31 characters in the name of a sheet. */
export function toXlsx(rows: readonly Cell[][], widths: number[], about: [string, string][], names: { table: string; about: string }): Uint8Array {
  const part = (name: string, type: string) => `<Override PartName="/xl/${name}.xml" ContentType="${TYPE}.${type}+xml"/>`;
  const relation = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  const relations = (content: string) => `${HEADER}<Relationships xmlns="${PACKAGE}/relationships">${content}</Relationships>`;
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEADER}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('workbook', 'sheet.main')}${part('worksheets/sheet1', 'worksheet')}${part('worksheets/sheet2', 'worksheet')}${part('styles', 'styles')}</Types>`,
    '_rels/.rels': relations(relation(1, 'officeDocument', 'xl/workbook.xml')),
    'xl/workbook.xml': `${HEADER}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${escapeXml(names.table)}" sheetId="1" r:id="rId1"/><sheet name="${escapeXml(names.about)}" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${escapeXml(names.table.replaceAll("'", "''"))}'!$A$1:$${columnName(widths.length - 1)}$${rows.length}</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': relations(relation(1, 'worksheet', 'worksheets/sheet1.xml') + relation(2, 'worksheet', 'worksheets/sheet2.xml') + relation(3, 'styles', 'styles.xml')),
    'xl/styles.xml': `${HEADER}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7EEF8"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet(rows, widths, true),
    'xl/worksheets/sheet2.xml': sheet(about, [28, 90], false),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, strToU8(content)])), { level: 6 });
}
