import { AttemptCycle } from '../results/marks-plan.data';
import { ExamCycleData } from '../setup/exam-settings.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';
import { AttendancePaperPlan, PaperStudent, attendancePapers, presentOf } from './end-semester-attendance.data';

/**
 * Dummy Numbering (EP-14): the confidential number each student's answer script carries for a paper, worked out on the
 * screen and stored on Save. The screen offers Ordered, Random shuffle and Sequence shuffle from a starting number
 * ("From"); students are taken in register number order and only those present (End Semester Attendance) are numbered.
 *
 * The data set always uses ORDERED from a fixed starting number, so every run gives every script the same number and
 * mark entry can work it out without reading the screen:
 *
 *   From = C x 1,000,000 + B x 100,000 + S x 10,000 + N x 100 + 1
 *     C: the cycle: the exam number (1-8, batch 2022's semester) of an end-semester cycle, 9 for the supplementary cycle
 *     B: the subject's department: 1 CSE, 2 ECE
 *     S, N: the subject's own semester and serial (CS1003 -> 1 and 03)
 *   then the present students in register number order get From, From + 1, ...
 *
 * e.g. semester 1, CS1003, the first CSE student by register number: 1 1 1 03 01 = 1110301. A paper holds at most 99
 * students in its block, so no two papers of a cycle ever overlap (the app refuses a number another paper holds).
 * Seniors and juniors who write one paper are numbered together, so a script's number does not give the batch away.
 */

export const DUMMY_MODE = 'Ordered';

const cycleDigit = (cycle: AttemptCycle): number => (cycle === 'SUPPLEMENTARY' ? 9 : cycle);

/** The starting number of a subject's paper in a cycle. */
export const dummyFromNo = (cycle: AttemptCycle, subject: Pick<SubjectData, 'branch' | 'semester' | 'serial'>): number =>
  cycleDigit(cycle) * 1_000_000 + (subject.branch === 'CSE' ? 1 : 2) * 100_000 + subject.semester * 10_000 + subject.serial * 100 + 1;

export interface DummyNumber extends PaperStudent {
  dummyNo: number;
}

/** One paper's numbering. A paper whose students are all absent has nothing to number (`numbers` empty, From/To null). */
export interface DummyPaperPlan {
  paper: AttendancePaperPlan;
  qpCode: string;
  fromNo: number | null;
  toNo: number | null;
  /** Present students only, in register number order, each with their number. */
  numbers: DummyNumber[];
}

export function dummyPaperOf(paper: AttendancePaperPlan, cycle: AttemptCycle): DummyPaperPlan {
  const present = presentOf(paper);
  const from = dummyFromNo(cycle, paper.subject);
  const numbers = present.map((s, i) => ({ ...s, dummyNo: from + i }));
  return { paper, qpCode: paper.qpCode, fromNo: numbers.length ? from : null, toNo: numbers.length ? from + numbers.length - 1 : null, numbers };
}

const numbered = new Map<AttemptCycle, DummyPaperPlan[]>();

/** Every paper of a cycle (regular then arrear, see End Semester Attendance) with its numbering. */
export function dummyPapers(cycle: AttemptCycle): DummyPaperPlan[] {
  // Worked out once per cycle: mark entry looks up the number of every script of every batch.
  const plans = numbered.get(cycle) ?? attendancePapers(cycle).map((p) => dummyPaperOf(p, cycle));
  numbered.set(cycle, plans);
  return [...plans];
}

/**
 * FOR MARK ENTRY: the dummy number of a student's answer script for a subject written in a cycle, or null when the
 * student was absent (no script: the mark sheet's Dummy Number stays empty and VAL Mark is AB) or does not write it there.
 */
export function dummyNumberOf(admissionNo: string, subjectCode: string, cycle: AttemptCycle): number | null {
  const subject = subjectByCode(subjectCode);
  const plan = dummyPapers(cycle).find((p) => p.paper.subject.code === subject.code);
  return plan?.numbers.find((n) => n.student.admissionNo === admissionNo)?.dummyNo ?? null;
}

/**
 * The start of a cycle's B.R.Nos (bundle reference numbers): BR, the last two digits of the cycle's year, then OS (odd
 * semester), ES (even semester) or SP (supplementary): BR22OS for semester 1. A number from 001 follows.
 */
export const bundleRefPrefix = (cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): string =>
  `BR${String(cycle.year % 100).padStart(2, '0')}${cycle.term === 'Supplementary' ? 'SP' : cycle.semester === 'Odd' ? 'OS' : 'ES'}`;

/**
 * The B.R.No. of each paper when the papers are numbered for the first time: their place in the cycle's exam order
 * (date, session, Q.P. code) from 001. Exact for a cycle whose papers are all dated in `papersInExamOrder`.
 */
export const bundleRefsInExamOrder = (cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>, papersInExamOrder: readonly string[]): Map<string, string> =>
  new Map(papersInExamOrder.map((qp, i) => [qp, `${bundleRefPrefix(cycle)}${String(i + 1).padStart(3, '0')}`]));

/** The app's wording on this screen (refusals are worked out on screen, before anything is saved). */
export const DUMMY_TEXT = {
  enterFrom: 'Enter the starting number (From) first.',
  range: (from: number, to: number, students: number) => `The range ${from} to ${to} holds ${Math.max(0, to - from + 1)} numbers, but ${students} students need one.`,
  overlap: (from: number, last: number, other: { fromNo: number; toNo: number; qpCode: string }) =>
    `${from} to ${last} overlaps the numbers ${other.fromNo} to ${other.toNo} already given to ${other.qpCode}. Start after ${other.toNo} or choose another range.`,
  sequence: (students: number) =>
    `Sequence shuffle gives each ten students a run of ten consecutive numbers and mixes the runs, and ${students} students make fewer than two full runs of ten, so it would give the same result as Ordered. Use Random shuffle instead.`,
  numberAgain: 'This paper already has dummy numbers. Number it again?',
  clear: (qpCode: string) => `Clear the dummy numbers of ${qpCode}?`,
  exportFile: 'dummy-numbers.xlsx',
  exportTitle: (qpCode: string, bundleRefNo: string) => `Dummy numbers of ${qpCode}${bundleRefNo ? ` (B.R.No. ${bundleRefNo})` : ''}`,
} as const;
