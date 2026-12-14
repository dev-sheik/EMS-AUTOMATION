import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { SubjectData } from '../test-data/batch-2022';

const GENERATED = path.resolve(__dirname, '../test-data/generated');

/** Writes a subject-import workbook (the columns the EMS importer understands) and returns its path. */
export async function writeSubjectImport(fileName: string, year: number, subjects: readonly SubjectData[]): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Subjects');
  sheet.addRow([
    'Year', 'Major', 'SemesterNo', 'SubjectOrderNo', 'Code', 'Name', 'SubjectType', 'PaperType',
    'CIAMaximum', 'CIAMinimum', 'ESEMaximum', 'ESEMinimum', 'TOTMaximum', 'TOTMinimum', 'LTPC',
  ]);
  for (const s of subjects) {
    sheet.addRow([
      year, s.branch, s.semester, s.serial, s.code, s.name, s.type === 'Optional' ? 1 : 0, s.category,
      s.internalMax, s.internalMin, s.externalMax, s.externalMin, s.totalMax, s.totalMin,
      `${s.lecture}-${s.tutorial}-${s.practical}-${s.credits}`,
    ]);
  }
  fs.mkdirSync(GENERATED, { recursive: true });
  const file = path.join(GENERATED, fileName);
  await workbook.xlsx.writeFile(file);
  return file;
}

/** Every cell of every sheet as text, for "does the export contain X" checks. */
export async function readAllCellText(file: string): Promise<string[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const texts: string[] = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => texts.push(String(cell.text)))));
  return texts;
}
