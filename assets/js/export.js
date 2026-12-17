// export.js — CSV, Excel (SpreadsheetML) and JSON exports with no external libraries.
import { downloadBlob } from './ui.js?v=18';

function cellValue(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function toCSV(rows, columns, filename = 'export.csv') {
  const head = columns.map((c) => `"${String(c.label).replace(/"/g, '""')}"`).join(',');
  const body = rows.map((r) => columns.map((c) => {
    const v = c.value ? c.value(r) : r[c.key];
    return `"${cellValue(v).replace(/"/g, '""')}"`;
  }).join(',')).join('\r\n');
  downloadBlob('\uFEFF' + head + '\r\n' + body, filename, 'text/csv;charset=utf-8');
}

export function toExcel(rows, columns, filename = 'export.xls', sheetName = 'Data') {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const head = columns.map((c) => `<Cell ss:StyleID="h"><Data ss:Type="String">${esc(c.label)}</Data></Cell>`).join('');
  const body = rows.map((r) => `<Row>${columns.map((c) => {
    const v = c.value ? c.value(r) : r[c.key];
    const num = typeof v === 'number' && isFinite(v);
    return `<Cell><Data ss:Type="${num ? 'Number' : 'String'}">${esc(num ? v : cellValue(v))}</Data></Cell>`;
  }).join('')}</Row>`).join('');
  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="h"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#00142D" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="${esc(sheetName).slice(0, 30)}">
  <Table>
   <Row>${head}</Row>
   ${body}
  </Table>
 </Worksheet>
</Workbook>`;
  downloadBlob(xml, filename, 'application/vnd.ms-excel');
}

export function toJSON(obj, filename = 'backup.json') {
  downloadBlob(JSON.stringify(obj, null, 2), filename, 'application/json');
}

export function tableColumnsForPrint(columns, rows) {
  const head = columns.map((c) => `<th>${c.label}</th>`).join('');
  const body = rows.map((r) => `<tr>${columns.map((c) => `<td>${cellValue(c.value ? c.value(r) : r[c.key])}</td>`).join('')}</tr>`).join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}
