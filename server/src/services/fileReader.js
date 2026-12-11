import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';

/** Plain text from an ExcelJS cell value (rich text, hyperlinks, formulas, dates...). */
function cellText(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if (v.text !== undefined) return cellText(v.text); // hyperlink
    if (v.result !== undefined) return cellText(v.result); // formula
    if (v.error) return '';
    return '';
  }
  return String(v);
}

async function readXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    return { fatal: 'Could not read the Excel file. Save it as .xlsx (or CSV) and try again.' };
  }
  const sheet = wb.worksheets.find((ws) => ws.actualRowCount > 0);
  if (!sheet) return { fatal: 'The Excel file is empty.' };

  let headers = null;
  const records = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = [];
    for (let c = 1; c <= row.cellCount; c += 1) values.push(cellText(row.getCell(c).value).trim());
    if (!headers) {
      if (values.every((v) => !v)) return;
      headers = values.map((h, i) => h || `Column ${i + 1}`);
      return;
    }
    if (values.every((v) => !v)) return;
    const rec = { __row: rowNumber };
    headers.forEach((h, i) => {
      rec[h] = values[i] ?? '';
    });
    records.push(rec);
  });
  if (!headers) return { fatal: 'The Excel file has no header row.' };
  return { headers, records };
}

function readCsv(buffer) {
  let headers = [];
  let records;
  try {
    records = parse(buffer, {
      bom: true,
      columns: (header) => {
        headers = header.map((h, i) => String(h).trim() || `Column ${i + 1}`);
        return headers;
      },
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    });
  } catch (err) {
    return { fatal: `Could not read CSV: ${err.message}` };
  }
  records.forEach((r, i) => {
    r.__row = i + 2; // header is row 1
  });
  return { headers, records };
}

/**
 * Reads a .csv or .xlsx upload into { headers, records } where each record is
 * { [header]: text, __row: <row number in the file> }. Returns { fatal } on failure.
 */
export async function readTable(buffer, fileName = '') {
  const result = /\.xlsx$/i.test(fileName) ? await readXlsx(buffer) : readCsv(buffer);
  if (result.fatal) return result;
  if (!result.records.length) return { fatal: 'The file has no data rows.' };
  return result;
}
