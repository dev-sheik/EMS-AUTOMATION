import { SUPPLEMENTARY_CYCLE, cycleOfSemester } from '../setup/exam-settings.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';
import { arrearsWrittenIn } from '../results/marks-plan.data';
import { expectedRoll, regularSubjects } from './nominal-roll.data';
import { arrearPapers, qpCodeOf } from './qp-codes.data';

/**
 * Exam Timetable (EP-05): the date and session of every paper of a semester's end-semester exam, as the controller of
 * examinations publishes it. The app can generate one, but the published timetable is fixed here so every run checks the
 * same dates:
 *  - every department starts on the same day: the third Monday of November (Odd cycles) or of April (Even cycles);
 *  - written (theory) papers come first, one every other working day, in the forenoon;
 *  - practicals and project work follow on consecutive working days, also in the forenoon (the app leaves them to us:
 *    "Generate timetable" places written papers only);
 *  - working days skip Saturdays, Sundays and the full-day holidays of the data set;
 *  - arrear papers come after the department's own papers, one a working day, in the afternoon (the app's convention),
 *    because a student may not write a regular and an arrear paper on the same day.
 * Departments write their own papers (CS and EC codes differ), so CSE and ECE share the dates without sharing a paper.
 */
export type SessionCode = 'FORENOON' | 'AFTERNOON';
export const SESSION_LABEL: Record<SessionCode, string> = { FORENOON: 'FN', AFTERNOON: 'AN' };

export interface TimetableEntry {
  subject: SubjectData;
  qpCode: string;
  /** yyyy-mm-dd */
  examDate: string;
  session: SessionCode;
  /** Theory papers are "written": the app's generator places them; practicals and projects are set by hand. */
  written: boolean;
  /** Written as an arrear (listed in the "Arrear subjects" panel). */
  arrear: boolean;
  /** Students writing it: the whole department for a regular paper, those with the arrear for an arrear paper. */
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

/** The day the semester's exams start in every department: the third Monday of November or April. */
export function examStartDate(semester: number): string {
  const cycle = cycleOfSemester(semester);
  const first = cycle.semester === 'Odd' ? `${cycle.year}-11-01` : `${cycle.year + 1}-04-01`;
  let d = first;
  while (dayOfWeek(d) !== 1) d = addDays(d, 1);
  return addDays(d, 14);
}

/** The published timetable of one department for a semester's end-semester exam. */
export function timetableOf(branch: BranchCode, semester: number): TimetableEntry[] {
  const subjects = regularSubjects(branch, semester);
  const written = subjects.filter((s) => s.category === 'Theory');
  const others = subjects.filter((s) => s.category !== 'Theory');
  const writers = expectedRoll(branch, semester).length;
  const entries: TimetableEntry[] = [];
  let day = examStartDate(semester);
  written.forEach((subject, i) => {
    if (i > 0) day = nextWorkingDay(day, 2);
    entries.push({ subject, qpCode: qpCodeOf(subject), examDate: day, session: 'FORENOON', written: true, arrear: false, writers });
  });
  others.forEach((subject, i) => {
    day = written.length === 0 && i === 0 ? day : nextWorkingDay(day);
    entries.push({ subject, qpCode: qpCodeOf(subject), examDate: day, session: 'FORENOON', written: false, arrear: false, writers });
  });
  for (const { subject, students } of arrearPapers(branch, semester)) {
    day = nextWorkingDay(day);
    entries.push({ subject, qpCode: qpCodeOf(subject, semester), examDate: day, session: 'AFTERNOON', written: subject.category === 'Theory', arrear: true, writers: students });
  }
  return entries;
}

export const timetableOfSemester = (semester: number): TimetableEntry[] => (['CSE', 'ECE'] as const).flatMap((b) => timetableOf(b, semester));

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
  for (const a of arrearsWrittenIn('SUPPLEMENTARY')) writers.set(a.subjectCode, (writers.get(a.subjectCode) ?? 0) + 1);
  const subjects = [...writers.keys()].map(subjectByCode).sort((a, b) => qpCodeOf(a, 'SUPPLEMENTARY').localeCompare(qpCodeOf(b, 'SUPPLEMENTARY')));
  let day = supplementaryStartDate();
  return subjects.map((subject, i) => {
    if (i > 0) day = nextWorkingDay(day);
    return { subject, qpCode: qpCodeOf(subject, 'SUPPLEMENTARY'), examDate: day, session: 'FORENOON', written: subject.category === 'Theory', arrear: true, writers: writers.get(subject.code) as number };
  });
}

/** The department names the screen lists, for the start dates ("Start date of <name>"). */
export const BRANCH_NAMES = BATCH2022.branches.map((b) => b.name);

/** dd-mm-yyyy, as the abstract prints a date. */
export const shortDate = (date: string): string => date.split('-').reverse().join('-');

/** The abstract: papers and students per date and session. */
export function expectedAbstract(semester: number): { date: string; session: SessionCode; papers: number; students: number }[] {
  const slots = new Map<string, { date: string; session: SessionCode; papers: number; students: number }>();
  for (const branch of ['CSE', 'ECE'] as const) {
    for (const e of timetableOf(branch, semester).filter((x) => x.written)) {
      const key = `${e.examDate}${e.session}`;
      const slot = slots.get(key) ?? { date: e.examDate, session: e.session, papers: 0, students: 0 };
      slot.papers += 1;
      slot.students += e.writers;
      slots.set(key, slot);
    }
  }
  return [...slots.values()].sort((a, b) => a.date.localeCompare(b.date) || a.session.localeCompare(b.session));
}
