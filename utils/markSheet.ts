import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { MARK_SHEET_HEADINGS, MarkSheetHeading } from '../test-data/results/mark-entry.data';

const GENERATED = path.resolve(__dirname, '../test-data/generated');

/** One line of an exported mark sheet, as text by heading. */
export type MarkSheetLine = Record<MarkSheetHeading, string>;

/** What to do with a line: keep it as it is, change some cells, or leave it out of the sheet. */
export type LineEdit = 'keep' | 'drop' | Partial<Record<MarkSheetHeading, string | number | null>>;

const text = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'richText' in v) return v.richText.map((r) => r.text).join('');
  if (typeof v === 'object' && 'result' in v) return String(v.result ?? '');
  return String(v);
};

async function marksSheet(file: string): Promise<{ sheet: ExcelJS.Worksheet; col: Map<string, number> }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.getWorksheet('Marks');
  if (!sheet) throw new Error(`${file} has no "Marks" sheet`);
  const col = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, n) => col.set(text(cell.value).trim(), n));
  return { sheet, col };
}

/** The lines of an exported mark sheet (the "Marks" sheet), as text by heading. */
export async function readMarkSheet(file: string): Promise<MarkSheetLine[]> {
  const { sheet, col } = await marksSheet(file);
  const lines: MarkSheetLine[] = [];
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    const line = Object.fromEntries(MARK_SHEET_HEADINGS.map((h) => [h, col.has(h) ? text(row.getCell(col.get(h) as number).value).trim() : ''])) as MarkSheetLine;
    if (line['Register Number'] !== '' || line['Sub.Code'] !== '') lines.push(line);
  });
  return lines;
}

/**
 * Writes a new mark sheet from an exported one: every line goes through `edit` (keep, drop or change cells); the
 * values Export wrote (numbers stay numbers, register numbers stay text) are copied as they are. `without` leaves
 * whole columns out (for the "missing columns" refusal). Returns the new file's path.
 */
export async function writeMarkSheet(
  source: string,
  fileName: string,
  edit: (line: MarkSheetLine) => LineEdit,
  without: readonly MarkSheetHeading[] = [],
): Promise<string> {
  const { sheet, col } = await marksSheet(source);
  const headings = MARK_SHEET_HEADINGS.filter((h) => !without.includes(h));
  const out = new ExcelJS.Workbook();
  const target = out.addWorksheet('Marks');
  target.addRow([...headings]);
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    const line = Object.fromEntries(MARK_SHEET_HEADINGS.map((h) => [h, col.has(h) ? text(row.getCell(col.get(h) as number).value).trim() : ''])) as MarkSheetLine;
    if (line['Register Number'] === '' && line['Sub.Code'] === '') return;
    const change = edit(line);
    if (change === 'drop') return;
    const values = headings.map((h) => {
      if (change !== 'keep' && h in change) return change[h] ?? null;
      const at = col.get(h);
      return at === undefined ? null : (row.getCell(at).value ?? null);
    });
    const added = target.addRow(values);
    // Register numbers and codes stay text, as Export writes them.
    for (const h of ['Register Number', 'Major', 'Q.P.Code', 'Sub.Code'] as const) {
      const at = headings.indexOf(h as never);
      if (at >= 0) added.getCell(at + 1).numFmt = '@';
    }
  });
  fs.mkdirSync(GENERATED, { recursive: true });
  const file = path.join(GENERATED, fileName);
  await out.xlsx.writeFile(file);
  return file;
}
