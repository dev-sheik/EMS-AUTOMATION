import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import type { Download } from '@playwright/test';
import { BRANCH_CODE, StudentData, SubjectData } from '../test-data';

const GENERATED = path.resolve(__dirname, '../test-data/generated');

/** The importer's PaperType words for the form's category labels (it refuses "Project / viva voce"). */
const PAPER_TYPE: Record<SubjectData['category'], string> = {
  Theory: 'THEORY',
  Practical: 'PRACTICAL',
  'Project / viva voce': 'PROJECT',
};

/** Writes a subject-import workbook (the columns the EMS importer understands) and returns its path. */
export async function writeSubjectImport(fileName: string, year: number, subjects: readonly SubjectData[]): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Subjects');
  sheet.addRow([
    'Year', 'Major', 'SemesterNo', 'SubjectOrderNo', 'Code', 'Name', 'SubjectType', 'PaperType',
    'CIAMaximum', 'CIAMinimum', 'ESEMaximum', 'ESEMinimum', 'TOTMaximum', 'TOTMinimum', 'LTPC', 'Fees', 'ArrearFees',
  ]);
  for (const s of subjects) {
    sheet.addRow([
      year, BRANCH_CODE[s.branch], s.semester, s.serial, s.code, s.name, s.type === 'Optional' ? 1 : 0, PAPER_TYPE[s.category],
      s.internalMax, s.internalMin, s.externalMax, s.externalMin, s.totalMax, s.totalMin,
      `${s.lecture}-${s.tutorial}-${s.practical}-${s.credits}`, s.examFee, s.arrearFee,
    ]);
  }
  fs.mkdirSync(GENERATED, { recursive: true });
  const file = path.join(GENERATED, fileName);
  await workbook.xlsx.writeFile(file);
  return file;
}

const dmy = (iso: string) => iso.split('-').reverse().join('-');

/** The importer's columns for the details only full classes have (see StudentData.details). */
const DETAIL_COLUMNS = ['BloodGroup', 'Nationality', 'Medium', 'BoardingStatus', 'AdmissionQuota', 'DoorNoStreet', 'TownTaluk', 'CityDistrict', 'State', 'Country', 'PinNo'];

const detailsOf = ({ details: d }: StudentData): string[] =>
  d ? [d.bloodGroup, d.nationality, d.medium, d.boardingStatus, d.admissionQuota, d.doorNoStreet, d.townTaluk, d.cityDistrict, d.state, d.country, d.pinCode] : [];

/** Writes a student-import workbook (the columns the EMS importer understands) and returns its path. */
export async function writeStudentImport(fileName: string, year: number, students: readonly StudentData[]): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Students');
  sheet.addRow([
    'Admission no', 'Year', 'Major', 'Name', 'Initial', 'Gender', 'DOB', 'DOJ', 'Section', 'Roll no',
    'Parent name', 'Parent relation', 'Phone no', 'Email id', ...(students.some((s) => s.details) ? DETAIL_COLUMNS : []),
  ]);
  for (const s of students) {
    sheet.addRow([
      s.admissionNo, year, BRANCH_CODE[s.branch], s.name, s.initial, s.gender === 'Male' ? 'M' : 'F', dmy(s.dateOfBirth), dmy(s.admissionDate),
      s.section, s.rollNo, s.guardianName, s.guardianRelation, s.phone, s.email, ...detailsOf(s),
    ]);
  }
  fs.mkdirSync(GENERATED, { recursive: true });
  const file = path.join(GENERATED, fileName);
  await workbook.xlsx.writeFile(file);
  return file;
}

/** The rows of one sheet of a downloaded workbook, each cell as text (an empty cell is ''). */
export async function readSheetRows(download: Download, sheetName: string): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await download.path());
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) throw new Error(`${download.suggestedFilename()} has no sheet "${sheetName}"`);
  const rows: string[][] = [];
  sheet.eachRow((row) => rows.push(Array.from({ length: sheet.columnCount }, (_, i) => String(row.getCell(i + 1).text ?? '').trim())));
  return rows;
}

/** Every cell of every sheet as text, for "does the export contain X" checks. */
export async function readAllCellText(file: string): Promise<string[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const texts: string[] = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => texts.push(String(cell.text)))));
  return texts;
}

/** Writes a staff-import workbook (Name is the only required column) and returns its path. */
export async function writeStaffImport(
  fileName: string,
  staff: readonly { name: string; code: string; category: string; gender: string; department?: string; loginId: string }[],
): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Staff');
  sheet.addRow(['Name', 'Code', 'Category', 'Gender', 'Department', 'Login ID']);
  for (const s of staff) sheet.addRow([s.name, s.code, s.category, s.gender, s.department ?? '', s.loginId]);
  fs.mkdirSync(GENERATED, { recursive: true });
  const file = path.join(GENERATED, fileName);
  await workbook.xlsx.writeFile(file);
  return file;
}
