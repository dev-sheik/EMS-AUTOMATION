import { BranchCode } from '../setup/programmes-branches.data';
import { ExamCycleData } from '../setup/exam-settings.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { INTERNAL_TESTS, InternalTestData } from '../setup/internal-test-settings.data';
import { STUDENTS, StudentData, admissionNoOf, expectedRegisterNo, studentsOf } from '../setup/students.data';
import { SubjectData, subjectByCode, subjectsOfSemester } from '../setup/subjects.data';
import { arrearsWrittenIn, internalMark } from '../results/marks-plan.data';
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
export function testStartDate(test: InternalTestData, semester: number): string {
  const index = INTERNAL_TESTS.findIndex((t) => t.code === test.code);
  let day = addDays(examStartDate(semester), -21 * (INTERNAL_TESTS.length - index));
  while (!isTestDay(day)) day = addDays(day, 1);
  return day;
}

/**
 * The timetable of one branch in one test: paper n on the n-th test day (Monday to Friday, no holidays) from the
 * test's start, forenoon. Both branches write on the same days (their papers differ). The longest semester has 9
 * papers, under two weeks, so every test ends well before the next one and before the end-semester exam.
 */
export function internalTestTimetableOf(test: InternalTestData, branch: BranchCode, semester: number): TestPaperEntry[] {
  let day = testStartDate(test, semester);
  return testPapers(branch, semester).map((subject, i) => {
    if (i > 0) {
      day = addDays(day, 1);
      while (!isTestDay(day)) day = addDays(day, 1);
    }
    return { test, branch, subject, paperNo: i + 1, date: day, session: 'FORENOON' };
  });
}

export const internalTestTimetable = (test: InternalTestData, semester: number): TestPaperEntry[] =>
  (['CSE', 'ECE'] as const).flatMap((b) => internalTestTimetableOf(test, b, semester));

/** The number of "Paper #n" columns: the most papers any branch has. */
export const paperColumns = (semester: number): number => Math.max(...(['CSE', 'ECE'] as const).map((b) => testPapers(b, semester).length));

/* ---------- attendance ---------- */

/** Attendance is taken at the tests that have it (CIA1 and CIA2; the model examination has none). */
export const ATTENDANCE_TESTS: readonly InternalTestData[] = INTERNAL_TESTS.filter((t) => t.hasAttendance);

export interface TestAbsence {
  semester: number;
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
  { semester: 1, testCode: 'CIA1', admissionNo: admissionNoOf('ECE', 3), subjectCode: 'EC1002', why: 'Naveen Kumar was ill on the day' },
  { semester: 1, testCode: 'CIA2', admissionNo: admissionNoOf('CSE', 3), subjectCode: 'CS1003', why: 'Bharath Kumar missed the bus' },
  { semester: 1, testCode: 'CIA2', admissionNo: admissionNoOf('CSE', 5), subjectCode: 'CS1003', why: 'Arun Prasad was at a sports meet' },
  { semester: 2, testCode: 'CIA1', admissionNo: admissionNoOf('CSE', 4), subjectCode: 'CS2002', why: 'Divya Lakshmi was on medical leave' },
  { semester: 5, testCode: 'CIA2', admissionNo: admissionNoOf('ECE', 4), subjectCode: 'EC5001', why: 'Gayathri Devi was absent (the paper she later fails twice)' },
];

const studentOf = (admissionNo: string): StudentData => STUDENTS.find((s) => s.admissionNo === admissionNo) as StudentData;

/** How one paper's attendance should stand. */
export interface TestAttendanceLine {
  entry: TestPaperEntry;
  /** Every student of the branch in that semester writes it (no nominal roll). */
  registered: number;
  absentees: StudentData[];
  present: number;
}

/** The attendance of a test's papers, in the order the screen lists them (date, session, subject code). */
export function expectedTestAttendance(test: InternalTestData, semester: number): TestAttendanceLine[] {
  return internalTestTimetable(test, semester)
    .map((entry) => {
      const registered = studentsOf(entry.branch).length;
      const absentees = TEST_ABSENCES.filter((a) => a.semester === semester && a.testCode === test.code && a.subjectCode === entry.subject.code).map((a) => studentOf(a.admissionNo));
      return { entry, registered, absentees, present: registered - absentees.length };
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
 * The cells a branch's grid must have for a semester: every student on the roll against the regular subjects of the
 * semester, plus the arrears of the marks plan written in this cycle. The app keeps internal marks per cycle and works
 * a result out from the internal and external marks of the same cycle, so an arrear attempt needs its internal mark
 * entered again; it is the same mark the student earned (internal marks carry over).
 */
export function internalMarkCells(branch: BranchCode, semester: number): InternalMarkCell[] {
  const regular = expectedRoll(branch, semester).flatMap((line) =>
    line.papers.map((code) => ({ student: line.student, registerNo: line.registerNo, subject: subjectByCode(code), mark: internalMark(line.student.admissionNo, code), arrear: false })),
  );
  const arrears = arrearsWrittenIn(semester)
    .map((a) => ({ student: studentOf(a.admissionNo), subject: subjectByCode(a.subjectCode) }))
    .filter((a) => a.student.branch === branch)
    .map((a) => ({ ...a, registerNo: expectedRegisterNo(a.student), mark: internalMark(a.student.admissionNo, a.subject.code), arrear: true }));
  return [...regular, ...arrears];
}

/** The subject columns of a branch's grid, in the screen's order (semester, serial, code). */
export function internalMarkColumns(branch: BranchCode, semester: number): SubjectData[] {
  const subjects = new Map(internalMarkCells(branch, semester).map((c) => [c.subject.code, c.subject]));
  return [...subjects.values()].sort((a, b) => a.semester - b.semester || a.serial - b.serial || a.code.localeCompare(b.code));
}

/** The students of a branch's grid in the screen's order (register number). */
export function internalMarkStudents(branch: BranchCode, semester: number): { student: StudentData; registerNo: string }[] {
  return expectedRoll(branch, semester)
    .map((l) => ({ student: l.student, registerNo: l.registerNo }))
    .sort((a, b) => a.registerNo.localeCompare(b.registerNo, undefined, { numeric: true }));
}
