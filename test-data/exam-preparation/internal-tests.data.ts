import { BATCH_YEAR } from '../../config';
import { PROGRAMME_SEMESTERS, batchSemester, batchesInExam } from '../setup/batches.data';
import { BranchCode } from '../setup/programmes-branches.data';
import { ExamCycleData } from '../setup/exam-settings.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { INTERNAL_TESTS, InternalTestData } from '../setup/internal-test-settings.data';
import { ALL_STUDENTS, StudentData, admissionNoOf, classOf, expectedRegisterNo, studentByAdmissionNo } from '../setup/students.data';
import { SubjectData, subjectByCode, subjectsOfSemester } from '../setup/subjects.data';
import { internalMark } from '../results/marks-plan.data';
import { examStartDate } from './exam-timetable.data';
import { expectedRoll } from './nominal-roll.data';

/**
 * The internal assessment of a semester: the internal tests (Setup > Internal Test Settings: CIA1, CIA2, MODEL) are
 * timetabled (EP-08 Internal Test Timetable), attendance is taken at each paper of the tests that have attendance (EP-12
 * Internal Test Attendance), and at the end the internal mark of every subject is recorded (EP-15 Internal Marks
 * Processing).
 *
 * How the app turns tests into the internal mark (read from its source): it does not. No screen takes per-test marks;
 * the test maxima of Internal Test Settings are not used by any other screen, and test attendance does not feed any
 * mark. Internal Marks Processing takes the final internal mark of each student and subject as typed, out of the
 * subject's internal maximum (theory 40, laboratory 60), with the decimal places of Exam Settings (0 here). So the
 * recorded internal mark is exactly `internalMark()` of the marks plan, with no conversion or rounding in between.
 *
 * Every batch has its own tests timetable and internal marks (the semester it is in), all in the same weeks; attendance
 * lists the papers of every batch together. "exam" is the exam number (batch 2022's semester).
 */

/** The screens' "Year · semester" choice: the semester of an end-semester cycle, e.g. "2022 · Odd semester". */
export const semesterOptionLabel = (cycle: Pick<ExamCycleData, 'year' | 'semester'>): string => `${cycle.year} · ${cycle.semester} semester`;

/* ---------- working days ---------- */

const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (date: string, days: number): string => iso(new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000));
const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
/** Any holiday of the data set, full day or not: the timetable flags every one of them in the paper's cell. */
const holidayDates = new Set(HOLIDAYS.map((h) => h.date));
const fullDayHolidays = new Set(HOLIDAYS.filter((h) => h.fullDay).map((h) => h.date));
/** A day a college holds a test: Monday to Friday, not a holiday. */
const isTestDay = (date: string) => dayOfWeek(date) !== 0 && dayOfWeek(date) !== 6 && !holidayDates.has(date);
export const isSunday = (date: string): boolean => dayOfWeek(date) === 0;

/**
 * What the screen's "Fill dates" gives papers 1..count from a start date (the app's own rule, `workingDays` in its shared
 * package): consecutive days, skipping Sundays and full-day holidays only. Saturdays are test days to the app.
 */
export function fillDates(start: string, count: number): string[] {
  const days: string[] = [];
  for (let day = start; days.length < count; day = addDays(day, 1)) {
    if (!isSunday(day) && !fullDayHolidays.has(day)) days.push(day);
  }
  return days;
}

/* ---------- timetable ---------- */

/** Every internal test of the data set is timetabled each semester. */
export const TIMETABLED_TESTS: readonly InternalTestData[] = INTERNAL_TESTS;

export const internalTestByCode = (code: string): InternalTestData => {
  const found = INTERNAL_TESTS.find((t) => t.code === code);
  if (!found) throw new Error(`No internal test ${code} in the data set`);
  return found;
};

/** One paper of an internal test: a subject of the branch's semester with its date and session. */
export interface TestPaperEntry {
  test: InternalTestData;
  branch: BranchCode;
  batch: number;
  subject: SubjectData;
  /** The "Paper #n" column of the grid (1-based). */
  paperNo: number;
  /** yyyy-mm-dd */
  date: string;
  session: 'FORENOON' | 'AFTERNOON';
}

/**
 * The papers of a branch in an internal test: the theory subjects of its semester (electives too: the app lists the whole
 * semester and needs no nominal roll). Since the dev change of 2026-12-21 the app timetables only theory and theory-cum-
 * practical subjects (laboratories, projects and internships have no written internal test), in serial order.
 */
export const testPapers = (branch: BranchCode, semester: number): SubjectData[] =>
  [...subjectsOfSemester(branch, semester)].filter((s) => s.category === 'Theory').sort((a, b) => a.serial - b.serial || a.code.localeCompare(b.code));

/**
 * When a test starts: tests are three weeks apart and the last one ends before the end-semester exam, so test i of N
 * starts on the Monday 3 x (N - i) weeks before the exam's start (CIA1 9 weeks, CIA2 6 weeks, MODEL 3 weeks before),
 * moved to the next test day if that Monday is a holiday.
 */
export function testStartDate(test: InternalTestData, exam: number): string {
  const index = INTERNAL_TESTS.findIndex((t) => t.code === test.code);
  let day = addDays(examStartDate(exam), -21 * (INTERNAL_TESTS.length - index));
  while (!isTestDay(day)) day = addDays(day, 1);
  return day;
}

/**
 * The timetable of a batch's branch in one test: paper n on the n-th test day (Monday to Friday, no holidays) from the
 * test's start, forenoon. Both branches write on the same days (their papers differ), and so does every batch. The
 * longest semester has 9 papers, under two weeks, so every test ends well before the next one and before the
 * end-semester exam.
 */
export function internalTestTimetableOf(test: InternalTestData, branch: BranchCode, exam: number, batch: number = BATCH_YEAR): TestPaperEntry[] {
  let day = testStartDate(test, exam);
  return testPapers(branch, batchSemester(batch, exam)).map((subject, i) => {
    if (i > 0) {
      day = addDays(day, 1);
      while (!isTestDay(day)) day = addDays(day, 1);
    }
    return { test, branch, batch, subject, paperNo: i + 1, date: day, session: 'FORENOON' };
  });
}

/** A batch's timetable of a test: the screen shows one batch at a time (batch 2022 unless another is given). */
export const internalTestTimetable = (test: InternalTestData, exam: number, batch: number = BATCH_YEAR): TestPaperEntry[] =>
  (['CSE', 'ECE'] as const).flatMap((b) => internalTestTimetableOf(test, b, exam, batch));

/** The number of "Paper #n" columns: the most papers any branch has in the batch's semester. */
export const paperColumns = (semester: number): number => Math.max(...(['CSE', 'ECE'] as const).map((b) => testPapers(b, semester).length));

/* ---------- attendance ---------- */

/** Attendance is taken at the tests that have it (CIA1 and CIA2; the model examination has none). */
export const ATTENDANCE_TESTS: readonly InternalTestData[] = INTERNAL_TESTS.filter((t) => t.hasAttendance);

export interface TestAbsence {
  exam: number;
  testCode: string;
  admissionNo: string;
  subjectCode: string;
  why: string;
}

/**
 * The planned absences at internal tests. An absence is recorded in attendance only: the app does not take it into
 * the internal mark (which is entered whole, see above), so the marks plan is untouched by these.
 */
export const TEST_ABSENCES: readonly TestAbsence[] = [
  { exam: 1, testCode: 'CIA1', admissionNo: admissionNoOf('ECE', 3), subjectCode: 'EC1002', why: 'Naveen Kumar was ill on the day' },
  { exam: 1, testCode: 'CIA2', admissionNo: admissionNoOf('CSE', 3), subjectCode: 'CS1003', why: 'Bharath Kumar missed the bus' },
  { exam: 1, testCode: 'CIA2', admissionNo: admissionNoOf('CSE', 5), subjectCode: 'CS1003', why: 'Arun Prasad was at a sports meet' },
  { exam: 2, testCode: 'CIA1', admissionNo: admissionNoOf('CSE', 4), subjectCode: 'CS2002', why: 'Divya Lakshmi was on medical leave' },
  { exam: 5, testCode: 'CIA2', admissionNo: admissionNoOf('ECE', 4), subjectCode: 'EC5001', why: 'Gayathri Devi was absent (the paper she later fails twice)' },
  { exam: 3, testCode: 'CIA1', admissionNo: admissionNoOf('CSE', 3, 2023), subjectCode: 'CS1002', why: 'Dinesh Kumar joined the college late' },
  { exam: 5, testCode: 'CIA1', admissionNo: admissionNoOf('ECE', 2, 2024), subjectCode: 'EC1003', why: 'Revathi Sri was ill on the day' },
  { exam: 7, testCode: 'CIA2', admissionNo: admissionNoOf('CSE', 6, 2025), subjectCode: 'CS1001', why: 'Oviya Sri was at a cultural festival' },
].filter((a) => ALL_STUDENTS.some((s) => s.admissionNo === a.admissionNo)); // only the batches in the data set

/** How one paper's attendance should stand. */
export interface TestAttendanceLine {
  entry: TestPaperEntry;
  /** Every student of the batch's branch in that semester writes it (no nominal roll). */
  registered: number;
  /**
   * What the count becomes on a later visit when the class has changed since: the app lists a past test's writers from
   * the class as it is today, so someone who joined later is added and someone on a break or moved is left out.
   */
  registeredLater: number[];
  absentees: StudentData[];
  present: number;
}

/** The sizes a batch's class has in the semesters after this one, when they differ from its size now. */
function laterClassSizes(branch: BranchCode, batch: number, semester: number): number[] {
  const now = classOf(branch, batch, semester).length;
  const later = Array.from({ length: Math.max(0, PROGRAMME_SEMESTERS - semester) }, (_, i) => classOf(branch, batch, semester + 1 + i).length);
  return [...new Set(later)].filter((n) => n !== now);
}

/** The attendance of a test's papers, every batch's, in the order the screen lists them (date, session, subject code). */
export function expectedTestAttendance(test: InternalTestData, exam: number): TestAttendanceLine[] {
  return batchesInExam(exam)
    .flatMap((batch) => internalTestTimetable(test, exam, batch))
    .map((entry) => {
      const semester = batchSemester(entry.batch, exam);
      const registered = classOf(entry.branch, entry.batch, semester).length;
      const absentees = TEST_ABSENCES.filter((a) => a.exam === exam && a.testCode === test.code && a.subjectCode === entry.subject.code).map((a) => studentByAdmissionNo(a.admissionNo));
      return { entry, registered, registeredLater: laterClassSizes(entry.branch, entry.batch, semester), absentees, present: registered - absentees.length };
    })
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.entry.subject.code.localeCompare(b.entry.subject.code));
}

/** dd-mm-yyyy, as these screens print a date. */
export const dmy = (date: string): string => date.split('-').reverse().join('-');

/* ---------- internal marks ---------- */

/** One cell of the internal marks grid: a student's internal mark of a subject in the semester's cycle. */
export interface InternalMarkCell {
  student: StudentData;
  registerNo: string;
  subject: SubjectData;
  /** Out of the subject's internal maximum: exactly `internalMark()` of the marks plan. */
  mark: number;
  /** An arrear written again in this cycle: it needs its internal mark in this cycle too, the one it carries. */
  arrear: boolean;
}

/**
 * The cells the grid of a batch's branch must have for an exam: every student on the roll against the regular subjects of
 * the semester, plus the arrears of the marks plan written in this cycle. The app keeps internal marks per cycle and
 * works a result out from the internal and external marks of the same cycle, so an arrear attempt needs its internal
 * mark entered again; it is the same mark the student earned (internal marks carry over).
 */
export function internalMarkCells(branch: BranchCode, exam: number, batch: number = BATCH_YEAR): InternalMarkCell[] {
  const roll = expectedRoll(branch, exam, batch);
  const regular = roll.flatMap((line) =>
    line.papers.map((code) => ({ student: line.student, registerNo: line.registerNo, subject: subjectByCode(code), mark: internalMark(line.student.admissionNo, code), arrear: false })),
  );
  const arrears = roll.flatMap((line) =>
    line.arrears.map((subject) => ({ student: line.student, subject, registerNo: expectedRegisterNo(line.student), mark: internalMark(line.student.admissionNo, subject.code), arrear: true })),
  );
  return [...regular, ...arrears];
}

/** The subject columns of a branch's grid, in the screen's order (semester, serial, code). */
export function internalMarkColumns(branch: BranchCode, exam: number, batch: number = BATCH_YEAR): SubjectData[] {
  const subjects = new Map(internalMarkCells(branch, exam, batch).map((c) => [c.subject.code, c.subject]));
  return [...subjects.values()].sort((a, b) => a.semester - b.semester || a.serial - b.serial || a.code.localeCompare(b.code));
}

/** The students of a branch's grid in the screen's order (register number). */
export function internalMarkStudents(branch: BranchCode, exam: number, batch: number = BATCH_YEAR): { student: StudentData; registerNo: string }[] {
  return expectedRoll(branch, exam, batch)
    .map((l) => ({ student: l.student, registerNo: l.registerNo }))
    .sort((a, b) => a.registerNo.localeCompare(b.registerNo, undefined, { numeric: true }));
}

/* ---------- Internal Test Attendance spec (EP-12) ---------- */

/** The screen's own wording (TestAttendancePage.tsx). */
export const TEST_ATTENDANCE_TEXT = {
  discardPrompt: 'Discard your unsaved changes?',
  notTakenNote: '(attendance not taken yet; everyone shows as present)',
  nobodyAbsent: 'Nobody is absent.',
  notTakenCount: '–',
} as const;

/** A test the batch's plan never takes attendance at (the model examination): its sheets stay unsaved. */
export const TEST_WITHOUT_ATTENDANCE: InternalTestData | undefined = INTERNAL_TESTS.find((t) => !t.hasAttendance);

/**
 * EP-12-R2: who writes a subject in an internal test, in register-number order: the students of the branch in that
 * semester who are registered for it on the semester's roll. A regular (Common) subject is written by every student of
 * the branch; an elective only by those who chose it, and in this data set nobody chose one (Auto leaves electives off
 * and the plan adds none), so an elective's sheet should list nobody.
 */
export function testWriters(subject: SubjectData, semester: number): { student: StudentData; registerNo: string }[] {
  return expectedRoll(subject.branch, semester)
    .filter((line) => line.papers.includes(subject.code))
    .map((line) => ({ student: line.student, registerNo: line.registerNo }))
    .sort((a, b) => a.registerNo.localeCompare(b.registerNo, undefined, { numeric: true }));
}

/** EP-12-R1: the subjects of a branch's semester with no written internal test (laboratories, projects, internships). */
export const subjectsWithoutTest = (branch: BranchCode, semester: number): SubjectData[] =>
  subjectsOfSemester(branch, semester).filter((s) => s.category !== 'Theory');

/** The first elective (Optional) subject with a written test in a semester, if the curriculum has one. */
export const firstWrittenElective = (branch: BranchCode, semester: number): SubjectData | undefined =>
  testPapers(branch, semester).find((s) => s.type === 'Optional');

/* ---------- Internal Marks Processing spec (EP-15) ---------- */

/** The screen's own wording (InternalMarksPage.tsx, internal-marks.service.ts, parseMarkText in the shared package). */
export const INTERNAL_MARKS_TEXT = {
  noRoll: 'No nominal roll has been saved for this cycle, batch and branch yet. Build it under Exam Preparation → Nominal Roll first.',
  discardPrompt: 'Discard your unsaved changes?',
  refused: 'That could not be done.',
  notAMark: (typed: string) => `"${typed}" is not a mark. Enter a number, AB or AS.`,
  aboveMax: (registerNo: string, code: string, mark: number, max: number) => `${registerNo} · ${code}: ${mark} is above the internal maximum of ${max}.`,
  notRegistered: (registerNo: string, code: string) => `${registerNo} · ${code}: the student is not registered for this subject in this cycle.`,
  /** The first line of an import's result ("2 rows read: 1 mark(s) to save, 0 unchanged, 1 error(s)."). */
  importSummary: (rows: number, marks: number, unchanged: number, errors: number, committed: boolean) =>
    `${rows} rows read: ${marks} mark(s) ${committed ? 'saved' : 'to save'}, ${unchanged} unchanged, ${errors} error(s).`,
  importError: (row: number, message: string) => `Row ${row}: ${message}`,
  /** Export Blank: the first row of the template. */
  blankHeading: (subject: Pick<SubjectData, 'code' | 'internalMax'>) => `${subject.code} (max ${subject.internalMax})`,
} as const;

/**
 * The semester the EP-15 spec works on. Semester 2 has both things it needs: an arrear column (Bharath Kumar re-sits
 * CS1003, so the other CSE students are not registered for it, EP-15-R1) and a cell whose change has no side effect.
 */
export const INTERNAL_MARKS_SEMESTER = 2;

/**
 * The one cell the EP-15 spec types into: Naveen Kumar's EC2002 in semester 2. He was absent for its end-semester
 * paper and the app left that result blank and unfinalized (known app gap, SKIP_ABSENTEE_AB_CHECK), so if the app
 * wrongly saves a change here (EP-15-R7) and the spec puts the mark back, no finalized result is reopened by it.
 */
export function internalMarksProbe(): InternalMarkCell {
  const cell = internalMarkCells('ECE', INTERNAL_MARKS_SEMESTER).find((c) => c.student.admissionNo === admissionNoOf('ECE', 3) && c.subject.code === 'EC2002');
  if (!cell) throw new Error('Naveen Kumar EC2002 must be on the semester 2 roll');
  return cell;
}

/** A different mark for a cell, still within its maximum: one less (or one more when it is 0). */
export const otherMark = (cell: InternalMarkCell): number => (cell.mark > 0 ? cell.mark - 1 : 1);

/** Texts that are no mark at all (EP-15-R2): a letter code, a negative number, a word. */
export const NOT_A_MARK = ['X1', '-1', 'abc'] as const;

/** The other two things a cell may hold besides a number (EP-15-R2): absent and shortage of attendance. */
export const MARK_CODES = ['AB', 'AS'] as const;

/** EP-15-R1: the (student, subject) pairs of a grid the student is not registered for: shown as cells with no box. */
export function unregisteredCells(branch: BranchCode, semester: number): { registerNo: string; subject: SubjectData }[] {
  const registered = new Set(internalMarkCells(branch, semester).map((c) => `${c.registerNo} ${c.subject.code}`));
  return internalMarkStudents(branch, semester)
    .flatMap((s) => internalMarkColumns(branch, semester).map((subject) => ({ registerNo: s.registerNo, subject })))
    .filter((c) => !registered.has(`${c.registerNo} ${c.subject.code}`));
}

/** Workbooks the EP-15 spec writes (test-data/generated, gitignored). */
export const INTERNAL_MARKS_FILES = {
  blank: 'internal-marks-blank.xlsx',
  oneWrongRow: 'internal-marks-one-wrong-row.xlsx',
  notRegistered: 'internal-marks-not-registered.xlsx',
} as const;
