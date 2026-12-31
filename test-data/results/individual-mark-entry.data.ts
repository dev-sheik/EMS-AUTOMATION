import { BATCH_YEAR } from '../../config';
import { ALL_STUDENTS, StudentData, batchAt, isSampled } from '../setup/students.data';
import { AttemptCycle } from './marks-plan.data';
import { MarkLine, SheetResult, branchNameOf, markLinesOf, outcomeOf } from './mark-entry.data';

/**
 * Individual Mark Entry (RS-02): one student's registered subjects in an exam cycle, with CIA and ESE marks typed per
 * subject, the paper's attendance (Status), and the total, grade, grade point and result the server works out. It is
 * where a single mark is corrected after the sheet upload (a re-totalled script, a late CIA mark); batch 2022's marks
 * come in through Mark Entry, so here they are checked student by student and only ever typed when one is missing.
 *
 * A mark typed here replaces the uploaded valuation: the row's VAL Mark (on Mark Entry) is cleared. A test that changes
 * a mark therefore puts the plan's mark back here AND has Mark Entry upload the row again, which restores VAL.
 */

/** The Result column's words. */
export const RESULT_LABEL: Record<SheetResult, string> = { PASS: 'Pass', RA: 'Re-appear', AB: 'Absent' };

/** The headings of the student's table, in order. */
export const INDIVIDUAL_HEADINGS = ['Sem', 'Code', 'Name', 'Status', 'Cr.', 'CIA Max', 'CIA Min', 'ESE Max', 'ESE Min', 'TOT Max', 'TOT Min', 'CIA Mark', 'ESE Mark', 'Mod.', 'TOT Mark', 'Grade', 'GP', 'Result'] as const;

/** A student's papers in a cycle, in the screen's order (semester, serial, code): arrears of earlier semesters first. */
export function papersOfStudent(student: StudentData, attempt: AttemptCycle): MarkLine[] {
  return markLinesOf(student.branch, attempt, attempt === 'SUPPLEMENTARY' ? BATCH_YEAR : batchAt(student, attempt))
    .filter((l) => l.student.admissionNo === student.admissionNo)
    .sort((a, b) => a.subject.semester - b.subject.semester || a.subject.serial - b.subject.serial || a.subject.code.localeCompare(b.subject.code));
}

/**
 * The students of every batch looked up in a cycle: those who write anything in it (in a supplementary exam only the ones
 * with arrears), and of a full class the samples (isSampled). Everyone's marks are checked on Final Mark Review.
 */
export const studentsOfCycle = (attempt: AttemptCycle): StudentData[] => ALL_STUDENTS.filter((s) => isSampled(s) && papersOfStudent(s, attempt).length > 0);

/** The student card above the table: the batch is the one the student is in today (batch 2022 unless another is given). */
export const studentCard = (student: StudentData, semesterNo: number, batch: number = BATCH_YEAR) => ({
  Programme: branchNameOf(student.branch),
  Batch: String(batch),
  Semester: String(semesterNo),
  'Roll no.': student.rollNo,
});

/** A number as the table prints it: "–" for none. */
export const shown = (n: number | null): string => (n === null ? '–' : String(n));

/** A paper with one of its marks corrected: total, grade, grade point and result worked out again (RS-02-R5). */
export function corrected(line: MarkLine, marks: { cia?: number; ese?: number }): MarkLine {
  const cia = marks.cia ?? line.cia;
  const val = marks.ese ?? line.val;
  return { ...line, cia, val, ...outcomeOf(line.subject, cia, val) };
}

/** What a withheld paper shows: no total and no grade point, only the grade "WH". */
export const WITHHELD_OUTCOME = { total: '–', grade: 'WH', gradePoint: '–', result: 'Withheld' } as const;

/** Something typed in a mark cell that is not a mark, and the app's refusal beside it (the cell turns invalid). */
export const NOT_A_MARK = 'X1';

/** The app's wording on the Individual Mark Entry screen. */
export const INDIVIDUAL_TEXT = {
  prompt: 'Enter a register number or roll number and choose GET.',
  help: 'CIA: a number, AB or AS. ESE: a number, AB or WH.',
  notOnRoll: (q: string) => `No student with register or roll number "${q}" is on the nominal roll of this exam cycle.`,
  eseAboveMax: (code: string, mark: number, max: number) => `${code}: the end semester mark ${mark} is above the maximum of ${max}.`,
  ciaAboveMax: (code: string, mark: number, max: number) => `${code}: the internal mark ${mark} is above the maximum of ${max}.`,
  /** The line above the table while results wait for Final Mark Review, and the Result column of each of them. */
  waiting: (open: number, all: number) => `${open} of ${all} subjects are not finalized yet, so their result is not shown and they cannot be corrected here.`,
  notFinalized: 'Not finalized',
  discard: 'Discard your unsaved changes?',
  published: 'The results of this exam cycle are published, so marks cannot be changed. Unpublish them under Setup → Result Publication first.',
  /** A roll number two students share (roll numbers restart in each branch): refused, the register number is needed (RS-02-R1). */
  ambiguous: (q: string) => `More than one student has the number "${q}". Use the register number.`,
  /** A number nobody has, for the "not on the roll" refusal. */
  unknownNumber: 'NOSUCH999',
} as const;
