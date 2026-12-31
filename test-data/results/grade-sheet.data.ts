import { BATCH_YEAR } from '../../config';
import { byNumber } from '../remember';
import { regularSubjects } from '../exam-preparation/nominal-roll.data';
import { cycleOfSemester, type ExamCycleData } from '../setup/exam-settings.data';
import { FINAL_CLASSIFICATION_SCHEME } from '../setup/final-classification.data';
import { SEMESTER_GRADE_SCHEME } from '../setup/semester-grades.data';
import { ALL_STUDENTS, batchAt, expectedRegisterNo, firstExamOf, studentByAdmissionNo, type StudentData } from '../setup/students.data';
import { SEMESTERS, type SubjectData } from '../setup/subjects.data';
import { SKIP_ABSENTEE_AB_CHECK, type AttemptCycle, externalMark, internalMark, plannedOutcome } from './marks-plan.data';

/**
 * Consolidated Grade Sheet (RS-03): what the app must show for every student, worked out from the marks plan and the
 * scheme data with the app's own rules. Pure functions, no screen access. Each batch has its own list and sheets; a batch
 * still studying shows the semesters it has finished.
 *
 * The rules, with where they live in the dev repo (perinbaraj-dev):
 * - A paper's result: packages/shared/src/student-results.ts `computeResult`. Absent in the end-semester exam gives
 *   the absent grade (UA); otherwise total = internal + external (+ moderation, none in the plan). It is a pass only
 *   when internal >= internalMin, external >= externalMin and total >= totalMin; a pass takes the first semester-grade
 *   band whose "marks from".."marks to" holds the TOTAL (raw marks; every subject is out of 100 here).
 * - The courses on the sheet: apps/server/src/grade-sheet/grade-sheet.service.ts `gather` (lines ~171-248). Only cycles
 *   marked published under Setup > Result Publication count. Each registered course gets one line with its LATEST
 *   passing attempt ("Month & year of passing" = "<Odd|Even> semester <cycle year>"); a course with no pass yet adds to
 *   "not cleared". `firstAttempt` is false as soon as any course's FIRST attempt was not a pass (absent counts as not).
 * - CGPA: packages/shared/src/grade-sheet.ts `cgpaOf`: sum(credits x grade point) / sum(credits) over cleared courses,
 *   rounded to the CGPA decimals (Exam Settings: 2). Total credits are rounded to 2 decimals.
 * - Classification: grade-sheet.service.ts `sheet` (lines ~94-96): the final-classification band with cgpaFrom <= CGPA
 *   <= cgpaTo; "first attempt" wording when firstAttempt, otherwise the "cleared with arrear" wording (an empty one
 *   falls back to the band's grade). The scheme's "for rejoin categories" column is NOT used by the app.
 * - The courses each student registers for are the regular (Common) subjects of every semester: the nominal roll's
 *   Auto leaves electives off (test-data/exam-preparation/nominal-roll.data.ts) and the plan adds none by hand.
 */

/* ---------- cycles ---------- */

/**
 * The supplementary exam after semester 8. Its year and semester must be those of semester 8 (2025, Even): the app works
 * a student's semester out from the cycle's year and odd/even, and a 2026 cycle would put the batch in semester 9, past
 * the programme, so nobody would be on its roll (nominal-roll.service.ts `auto`).
 */
export const SUPPLEMENTARY_CYCLE: Pick<ExamCycleData, 'year' | 'semester' | 'term'> = {
  year: BATCH_YEAR + 3,
  semester: 'Even',
  term: 'Supplementary',
};

/** How far batch 2022's results are published: through the semester-8 exam, or also the supplementary after it. */
export type PublishedThrough = 'SEMESTER_8' | 'SUPPLEMENTARY';

const cycleOf = (c: AttemptCycle): Pick<ExamCycleData, 'year' | 'semester'> => (c === 'SUPPLEMENTARY' ? SUPPLEMENTARY_CYCLE : cycleOfSemester(c));
const orderOf = (c: AttemptCycle): number => (c === 'SUPPLEMENTARY' ? SEMESTERS + 1 : c);
const lastCycle = (through: PublishedThrough): AttemptCycle => (through === 'SUPPLEMENTARY' ? 'SUPPLEMENTARY' : SEMESTERS);

/** "Odd semester 2022": how the sheet names a cycle (grade-sheet.service.ts, SEMESTER map + cycle year). */
export const cycleWords = (c: AttemptCycle): string => {
  const cycle = cycleOf(c);
  return `${cycle.semester} semester ${cycle.year}`;
};

/* ---------- one paper ---------- */

interface GradeBand {
  from: number;
  to: number;
  grade: string;
  gradePoint: number;
}

/** The semester grade bands of batch 2022, highest first (the server orders them by "marks from", descending). */
export const GRADE_BANDS: readonly GradeBand[] = SEMESTER_GRADE_SCHEME.bands
  .map((b) => ({ from: Number(b['Marks from']), to: Number(b['Marks to']), grade: String(b.Grade), gradePoint: Number(b['Grade point']) }))
  .sort((a, b) => b.from - a.from);

/** Special result grades (Exam Settings > Special result grades). */
export const ABSENT_GRADE = 'UA';
export const REAPPEAR_GRADE = 'U';

export interface AttemptResult {
  cycle: AttemptCycle;
  internal: number;
  external: number | 'ABSENT';
  total: number | null;
  result: 'PASS' | 'REAPPEAR' | 'ABSENT';
  grade: string;
  gradePoint: number;
}

/** The result of one attempt at a paper, as `computeResult` gives it. The internal mark is entered again in an arrear cycle. */
export function attemptResult(admissionNo: string, subject: SubjectData, cycle: AttemptCycle): AttemptResult {
  const internal = internalMark(admissionNo, subject.code);
  const external = externalMark(admissionNo, subject.code, cycle);
  if (external === 'ABSENT') return { cycle, internal, external, total: null, result: 'ABSENT', grade: ABSENT_GRADE, gradePoint: 0 };
  const total = internal + external;
  const passed = internal >= subject.internalMin && external >= subject.externalMin && total >= subject.totalMin;
  if (!passed) return { cycle, internal, external, total, result: 'REAPPEAR', grade: REAPPEAR_GRADE, gradePoint: 0 };
  const band = GRADE_BANDS.find((b) => total >= b.from && total <= b.to);
  return { cycle, internal, external, total, result: 'PASS', grade: band?.grade ?? '', gradePoint: band?.gradePoint ?? 0 };
}

/** Every attempt at a paper up to and including `through`: the planned ones, or the single regular one in its own semester. */
export function attemptsAt(admissionNo: string, subject: SubjectData, through: AttemptCycle = 'SUPPLEMENTARY'): AttemptResult[] {
  const planned = plannedOutcome(admissionNo, subject.code);
  const cycles: AttemptCycle[] = planned ? planned.attempts.map((a) => a.cycle) : [firstExamOf(studentByAdmissionNo(admissionNo), subject.semester)];
  const attempts = cycles.filter((c) => orderOf(c) <= orderOf(through)).map((c) => attemptResult(admissionNo, subject, c));
  // Known app gap (SKIP_ABSENTEE_AB_CHECK, owner's instruction): an absence is left blank (pending) by the app instead of AB,
  // and the grade sheet ignores pending attempts, so the paper is neither cleared nor counted as not cleared.
  return SKIP_ABSENTEE_AB_CHECK ? attempts.filter((a) => a.result !== 'ABSENT') : attempts;
}

/* ---------- the sheet ---------- */

export interface SheetCourse {
  semesterNo: number;
  code: string;
  title: string;
  credits: number;
  grade: string;
  gradePoint: number;
  /** "Month & year of passing", e.g. "Odd semester 2022". */
  passedOn: string;
}

export interface ExpectedGradeSheet {
  student: StudentData;
  registerNo: string;
  /** Cleared courses, in the sheet's order (semester, then code). */
  courses: SheetCourse[];
  /** Codes of registered courses still without a pass. */
  notClearedCodes: string[];
  notCleared: number;
  firstAttempt: boolean;
  totalCredits: number;
  cgpa: number | null;
  classification: string;
  /** "Last appearance": the latest published cycle with an attempt of the student. */
  lastAppearance: string;
  /** Credit-weighted GPA of each semester's cleared courses (for reference: the app shows no GPA on this screen). */
  semesterGpa: Record<number, number | null>;
}

const round = (v: number, decimals: number) => Math.round(v * 10 ** decimals) / 10 ** decimals;

/** `cgpaOf` (packages/shared/src/grade-sheet.ts): credits x grade point over credits, rounded to `decimals`. */
export function cgpaOf(courses: readonly Pick<SheetCourse, 'credits' | 'gradePoint'>[], decimals = 2): { cgpa: number | null; credits: number } {
  let weighted = 0;
  let credits = 0;
  for (const c of courses) {
    if (c.credits <= 0) continue;
    weighted += c.credits * c.gradePoint;
    credits += c.credits;
  }
  return credits === 0 ? { cgpa: null, credits: 0 } : { cgpa: round(weighted / credits, decimals), credits: round(credits, 2) };
}

/** The final classification for a CGPA (grade-sheet.service.ts `sheet`). */
export function classificationOf(cgpa: number | null, firstAttempt: boolean): string {
  if (cgpa === null) return '';
  const band = FINAL_CLASSIFICATION_SCHEME.bands.find((b) => cgpa >= Number(b['CGPA from']) && cgpa <= Number(b['CGPA to']));
  if (!band) return '';
  const words = String(firstAttempt ? band['Classification: first attempt'] : band['Classification: cleared with arrear']);
  return words || String(band.Grade);
}

/**
 * The courses a student registers for over the 8 semesters: the regular subjects of the branch, semester by semester. A
 * lateral entry student has none of the first year's.
 */
export const registeredCourses = (student: StudentData): SubjectData[] =>
  Array.from({ length: SEMESTERS }, (_, i) => i + 1)
    .filter((semester) => semester >= (student.lateralFrom ?? 1))
    .flatMap((semester) => regularSubjects(student.branch, semester));

/** What the grade sheet of a student shows once results are published through `through`. */
export function expectedGradeSheet(admissionNo: string, through: PublishedThrough = 'SUPPLEMENTARY'): ExpectedGradeSheet {
  const student = studentByAdmissionNo(admissionNo);
  const last = lastCycle(through);
  const courses: SheetCourse[] = [];
  const notClearedCodes: string[] = [];
  let firstAttempt = true;
  let latest = 0;
  for (const subject of registeredCourses(student)) {
    const attempts = attemptsAt(admissionNo, subject, last);
    if (attempts.length === 0) continue;
    if (attempts[0]!.result !== 'PASS') firstAttempt = false;
    latest = Math.max(latest, ...attempts.map((a) => orderOf(a.cycle)));
    const pass = [...attempts].reverse().find((a) => a.result === 'PASS');
    if (!pass) {
      notClearedCodes.push(subject.code);
      continue;
    }
    courses.push({ semesterNo: subject.semester, code: subject.code, title: subject.name, credits: subject.credits, grade: pass.grade, gradePoint: pass.gradePoint, passedOn: cycleWords(pass.cycle) });
  }
  courses.sort((a, b) => a.semesterNo - b.semesterNo || a.code.localeCompare(b.code));
  const { cgpa, credits } = cgpaOf(courses);
  const semesterGpa: Record<number, number | null> = {};
  for (let n = 1; n <= SEMESTERS; n += 1) semesterGpa[n] = cgpaOf(courses.filter((c) => c.semesterNo === n)).cgpa;
  return {
    student,
    registerNo: expectedRegisterNo(student),
    courses,
    notClearedCodes,
    notCleared: notClearedCodes.length,
    firstAttempt,
    totalCredits: credits,
    cgpa,
    classification: classificationOf(cgpa, firstAttempt),
    lastAppearance: latest === 0 ? '' : cycleWords(latest === SEMESTERS + 1 ? 'SUPPLEMENTARY' : latest),
    semesterGpa,
  };
}

/**
 * Every student's sheet in one branch of a batch, in the order the student list shows them (register number): the batch as
 * it is after exam 8, so a student who rejoined is with the junior batch, bringing the semesters passed before the break.
 */
export const expectedGradeSheets = (branch: StudentData['branch'], through: PublishedThrough = 'SUPPLEMENTARY', batch: number = BATCH_YEAR): ExpectedGradeSheet[] =>
  ALL_STUDENTS.filter((s) => s.branch === branch && batchAt(s, SEMESTERS) === batch)
    .map((s) => expectedGradeSheet(s.admissionNo, through))
    .sort((a, b) => byNumber(a.registerNo, b.registerNo));

/** A number as the screen prints it: plain JavaScript text, so 8.1 (not 8.10) and 1.5. */
export const shown = (n: number | null): string => (n === null ? '' : String(n));

/* ---------- issuing ---------- */

/**
 * The register of issued sheets is permanent (no delete), so sheets are printed only on a throwaway database. The refusal
 * texts below are the server's (grade-sheet.service.ts `issue`) and the warning is the screen's (GradeSheetPage.tsx).
 */
export const notClearedWarning = (n: number): string =>
  `${n} registered course(s) are not cleared yet, so the sheet cannot be printed. Only cycles marked published under Result Publication are used.`;

/* ---------- printing ---------- */

/** The labelled lines of a printed sheet ("Name of the student", "Total credits earned" ...) by their label. */
export const printedDetails = (paper: { rows: string[][] }): Record<string, string> =>
  Object.fromEntries(paper.rows.filter((r) => r.length === 2).map(([label = '', value = '']) => [label, value]));

/** Why the app refuses a print, word for word (grade-sheet.service.ts). */
export const PRINT_REFUSALS = {
  noOriginal: 'No grade sheet has been issued to this student yet, so there is no original to duplicate.',
  serialTaken: (serialNo: string) => `The serial number ${serialNo} is already used.`,
} as const;
