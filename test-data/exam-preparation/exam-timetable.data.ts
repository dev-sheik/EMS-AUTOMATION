import { BATCH_YEAR } from '../../config';
import { remember } from '../remember';
import { batchSemester, batchesInExam } from '../setup/batches.data';
import { SUPPLEMENTARY_CYCLE, cycleOfSemester } from '../setup/exam-settings.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { studentByAdmissionNo } from '../setup/students.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';
import { arrearsWrittenIn } from '../results/marks-plan.data';
import { expectedRoll, regularSubjects } from './nominal-roll.data';
import { arrearPapers, qpCodeOf } from './qp-codes.data';

/**
 * Exam Timetable (EP-05): the date and session of every paper of an end-semester exam, as the controller of examinations
 * publishes it. The app can generate one, but the published timetable is fixed here so every run checks the same dates:
 *  - every department starts on the same day: the third Monday of November (Odd cycles) or of April (Even cycles);
 *  - written (theory) papers come first, one every other working day, in the forenoon. Neighbouring batches take turns:
 *    batches 2022 and 2024 write on days 1, 3, 5 ..., batches 2023 and 2025 on days 2, 4, 6 ... (from four batches on, two
 *    years write in the same session and share the halls);
 *  - practicals and project work follow on consecutive working days, also in the forenoon (the app leaves them to us:
 *    "Generate timetable" places written papers only);
 *  - working days skip Saturdays, Sundays and the full-day holidays of the data set;
 *  - an arrear that another batch writes as its regular paper in the same exam is that very paper: same question paper
 *    code, same date and session (the other batch's day, so the student has no paper of their own then);
 *  - other arrear papers come after the batch's own papers, one a working day, in the afternoon (the app's convention),
 *    because a student may not write a regular and an arrear paper on the same day.
 * Departments write their own papers (CS and EC codes differ), so CSE and ECE share the dates without sharing a paper.
 */
export type SessionCode = 'FORENOON' | 'AFTERNOON';
export const SESSION_LABEL: Record<SessionCode, string> = { FORENOON: 'FN', AFTERNOON: 'AN' };

export interface TimetableEntry {
  subject: SubjectData;
  /** The batch writing it: a paper two batches write has an entry (and a line on the screen) for each. */
  batch: number;
  qpCode: string;
  /** yyyy-mm-dd */
  examDate: string;
  session: SessionCode;
  /** Theory papers are "written": the app's generator places them; practicals and projects are set by hand. */
  written: boolean;
  /** Written as an arrear (listed in the "Arrear subjects" panel). */
  arrear: boolean;
  /** Students of the batch writing it: the whole class for a regular paper, those with the arrear for an arrear paper. */
  writers: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, days: number) => iso(new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000));
const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const fullDayHolidays = new Set(HOLIDAYS.filter((h) => h.fullDay).map((h) => h.date));
const isWorkingDay = (date: string) => dayOfWeek(date) !== 0 && dayOfWeek(date) !== 6 && !fullDayHolidays.has(date);
const nextWorkingDay = (date: string, after = 1) => {
  let d = date;
  for (let left = after; left > 0; ) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) left -= 1;
  }
  return d;
};

/** Whether the app may put a paper on a day: not a Sunday, not a full-day holiday (Saturdays are working days for it). */
export const isExamDay = (date: string): boolean => dayOfWeek(date) !== 0 && !fullDayHolidays.has(date);

/** Which exam day of an exam a date is: 1 is the start date, Sundays and holidays are not counted. */
export function examDayNumber(exam: number, date: string): number {
  let n = 0;
  for (let d = examStartDate(exam); d <= date; d = addDays(d, 1)) if (isExamDay(d)) n += 1;
  return n;
}

/** The free days between two dates. */
export const daysApart = (a: string, b: string): number => Math.abs(new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / 86_400_000;

/** The day an exam starts in every department: the third Monday of November or April. */
export function examStartDate(exam: number): string {
  const cycle = cycleOfSemester(exam);
  const first = cycle.semester === 'Odd' ? `${cycle.year}-11-01` : `${cycle.year + 1}-04-01`;
  let d = first;
  while (dayOfWeek(d) !== 1) d = addDays(d, 1);
  return addDays(d, 14);
}

/** A batch's own papers in an exam: the regular subjects of its semester. */
function regularEntries(branch: BranchCode, exam: number, batch: number): TimetableEntry[] {
  const subjects = regularSubjects(branch, batchSemester(batch, exam));
  const written = subjects.filter((s) => s.category === 'Theory');
  const others = subjects.filter((s) => s.category !== 'Theory');
  const writers = expectedRoll(branch, exam, batch).length;
  const entries: TimetableEntry[] = [];
  const add = (subject: SubjectData, examDate: string) =>
    entries.push({ subject, batch, qpCode: qpCodeOf(subject, exam), examDate, session: 'FORENOON', written: subject.category === 'Theory', arrear: false, writers });
  // Neighbouring batches take turns: one starts on the first day of the exam, the next on the day after.
  let day = examStartDate(exam);
  if ((batch - BATCH_YEAR) % 2 === 1) day = nextWorkingDay(day);
  written.forEach((subject, i) => {
    if (i > 0) day = nextWorkingDay(day, 2);
    add(subject, day);
  });
  others.forEach((subject, i) => {
    day = written.length === 0 && i === 0 ? day : nextWorkingDay(day);
    add(subject, day);
  });
  return entries;
}

/** The published timetable of one department for an exam, every batch that writes it (the oldest first). */
const departmentTimetable = (branch: BranchCode, exam: number): TimetableEntry[] => remember(timetables, `${branch} ${exam}`, () => datedPapers(branch, exam));
const timetables = new Map<string, TimetableEntry[]>();

function datedPapers(branch: BranchCode, exam: number): TimetableEntry[] {
  const batches = batchesInExam(exam);
  const regular = batches.flatMap((batch) => regularEntries(branch, exam, batch));
  // One question paper, one date: an arrear follows the regular paper of its subject, or an arrear already dated.
  const slots = new Map(regular.map((e) => [e.subject.code, { examDate: e.examDate, session: e.session }]));
  const arrears = batches.flatMap((batch) => {
    let day = regular.filter((e) => e.batch === batch).at(-1)?.examDate ?? examStartDate(exam);
    return arrearPapers(branch, exam, batch).map(({ subject, students }): TimetableEntry => {
      let slot = slots.get(subject.code);
      if (!slot) {
        day = nextWorkingDay(day);
        slot = { examDate: day, session: 'AFTERNOON' };
        slots.set(subject.code, slot);
      }
      return { subject, batch, qpCode: qpCodeOf(subject, exam), ...slot, written: subject.category === 'Theory', arrear: true, writers: students };
    });
  });
  return batches.flatMap((batch) => [...regular, ...arrears].filter((e) => e.batch === batch));
}

/** The published timetable of one batch's department for an exam (batch 2022 unless another is given). */
export const timetableOf = (branch: BranchCode, exam: number, batch: number = BATCH_YEAR): TimetableEntry[] =>
  departmentTimetable(branch, exam).filter((e) => e.batch === batch);

/** The whole published timetable of an exam: both departments, every batch that writes it. */
export const timetableOfSemester = (exam: number): TimetableEntry[] => (['CSE', 'ECE'] as const).flatMap((b) => departmentTimetable(b, exam));

/** The day the supplementary exam after semester 8 starts: the first working day of July (results of semester 8 are out on 20 June). */
export function supplementaryStartDate(): string {
  let d = `${SUPPLEMENTARY_CYCLE.year + 1}-07-01`;
  while (!isWorkingDay(d)) d = addDays(d, 1);
  return d;
}

/**
 * The published timetable of the supplementary exam: only arrear papers (it has no regular ones), one a working day
 * from the start date, in the forenoon (nobody writes a regular paper alongside, so the afternoon convention of an
 * end-semester exam does not apply), in Q.P. code order.
 */
export function supplementaryTimetable(): TimetableEntry[] {
  const writers = new Map<string, number>();
  for (const a of arrearsWrittenIn('SUPPLEMENTARY').filter((x) => studentByAdmissionNo(x.admissionNo).batch === BATCH_YEAR)) writers.set(a.subjectCode, (writers.get(a.subjectCode) ?? 0) + 1);
  const subjects = [...writers.keys()].map(subjectByCode).sort((a, b) => qpCodeOf(a, 'SUPPLEMENTARY').localeCompare(qpCodeOf(b, 'SUPPLEMENTARY')));
  let day = supplementaryStartDate();
  return subjects.map((subject, i) => {
    if (i > 0) day = nextWorkingDay(day);
    return { subject, batch: BATCH_YEAR, qpCode: qpCodeOf(subject, 'SUPPLEMENTARY'), examDate: day, session: 'FORENOON', written: subject.category === 'Theory', arrear: true, writers: writers.get(subject.code) as number };
  });
}

/** The department names the screen lists, for the start dates ("Start date of <name>"). */
export const BRANCH_NAMES = BATCH2022.branches.map((b) => b.name);

/** How the clash check names a paper in a student's own timetable: how it is written, then its code. */
export const studentPaperText = (e: TimetableEntry): string => `${e.arrear ? 'ARREAR' : 'REGULAR'}${e.subject.code}`;

/** dd-mm-yyyy, as the abstract prints a date. */
export const shortDate = (date: string): string => date.split('-').reverse().join('-');

/** The abstract: question papers and students per date and session (a paper two batches share counts once). */
export function expectedAbstract(exam: number): { date: string; session: SessionCode; papers: number; students: number }[] {
  const slots = new Map<string, { date: string; session: SessionCode; codes: Set<string>; students: number }>();
  for (const e of timetableOfSemester(exam).filter((x) => x.written)) {
    const key = `${e.examDate}${e.session}`;
    const slot = slots.get(key) ?? { date: e.examDate, session: e.session, codes: new Set<string>(), students: 0 };
    slot.codes.add(e.qpCode);
    slot.students += e.writers;
    slots.set(key, slot);
  }
  return [...slots.values()]
    .map(({ date, session, codes, students }) => ({ date, session, papers: codes.size, students }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.session.localeCompare(b.session));
}
