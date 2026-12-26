import { BATCH_YEAR } from '../../config';
import { ExamNo, hasBatch } from '../setup/batches.data';
import { ALL_STUDENTS, StudentData, admissionNoOf, firstExamOf, studentByAdmissionNo } from '../setup/students.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';

/**
 * The marks plan: what every student of every batch scores in every paper and attempt, so each run ends in the same
 * results, arrears and classification. Every results module reads its marks from here.
 *
 * Marks are given on the subject's own scales: internal out of `internalMax` (passing `internalMin`), external (the end
 * semester examination) out of `externalMax` (passing `externalMin`), total out of `totalMax` (passing `totalMin`).
 * Screens that take marks on another scale (an answer script out of 100, say) convert from these.
 *
 * Most papers are passed, with a mark that follows the student's ability and varies from paper to paper. The planned
 * failures below make arrears, a repeat failure and a supplementary examination happen for real.
 *
 * The app puts every pending arrear on the very next exam's nominal roll by itself (subjects re-attempt "every
 * semester", apps/server/src/nominal-roll/arrears.ts), so every retake below is in the next cycle.
 */

/**
 * Where an attempt is written: the exam number (1–8, see batches.data: for batch 2022 it is also the semester), or the
 * supplementary exam after the eighth.
 */
export type AttemptCycle = ExamNo;

export interface PlannedOutcome {
  admissionNo: string;
  subjectCode: string;
  /** Each attempt in order; the first is the regular one, in the exam of the subject's own semester. */
  attempts: { cycle: AttemptCycle; result: 'PASS' | 'FAIL' | 'ABSENT'; external?: number }[];
  why: string;
}

/**
 * KNOWN APP GAP (2026-12-23, main 5d09268), skipped on the owner's instruction: rules EP-13-R5 / RS-04-R3a say an exam
 * absentee's result becomes AB automatically from End Semester Attendance, but the app leaves it blank (pending), so it
 * is never finalized and never carried forward as an arrear. While this is true, a planned absence is checked only as a
 * blank result, and the attempts planned after it (the arrear) are dropped: the paper stays uncleared.
 * Set it to false once the devs fix the app, so AB and the arrear are expected again.
 */
export const SKIP_ABSENTEE_AB_CHECK = true;

/** What happens to batch 2022 whether or not other batches study beside it. */
const BATCH_2022_PLAN: readonly PlannedOutcome[] = [
  {
    admissionNo: admissionNoOf('CSE', 3), // Bharath Kumar
    subjectCode: 'CS1003',
    attempts: [
      { cycle: 1, result: 'FAIL', external: 22 },
      { cycle: 2, result: 'PASS', external: 38 },
    ],
    why: 'an ordinary arrear: failed in semester 1, cleared at the next exam (the semester 2 cycle)',
  },
  {
    admissionNo: admissionNoOf('ECE', 3), // Naveen Kumar
    subjectCode: 'EC2002',
    attempts: [
      { cycle: 2, result: 'ABSENT' },
      { cycle: 3, result: 'PASS', external: 41 },
    ],
    why: 'absent for an end-semester paper (marked absent in attendance), cleared as an arrear in the semester 3 cycle',
  },
  {
    admissionNo: admissionNoOf('CSE', 5), // Arun Prasad
    subjectCode: 'CS3006',
    attempts: [
      { cycle: 3, result: 'FAIL', external: 15 },
      { cycle: 4, result: 'PASS', external: 28 },
    ],
    why: 'a failed laboratory (external below 20 of 40), cleared in the semester 4 cycle',
  },
  {
    admissionNo: admissionNoOf('ECE', 4), // Gayathri Devi
    subjectCode: 'EC5001',
    attempts: [
      { cycle: 5, result: 'FAIL', external: 24 },
      { cycle: 6, result: 'FAIL', external: 27 },
      { cycle: 7, result: 'PASS', external: 36 },
    ],
    why: 'a repeated failure: failed in semester 5 and again as an arrear in semester 6, cleared in semester 7 (with batch 2023, which writes it as a regular paper in that exam)',
  },
  {
    admissionNo: admissionNoOf('CSE', 4), // Divya Lakshmi
    subjectCode: 'CS7002',
    attempts: [
      { cycle: 7, result: 'FAIL', external: 25 },
      { cycle: 8, result: 'FAIL', external: 26 },
      { cycle: 'SUPPLEMENTARY', result: 'PASS', external: 40 },
    ],
    why: 'still pending after semester 8: cleared in the supplementary examination',
  },
];

/**
 * Arrears between batches. Each is failed twice, so that the third attempt falls in the exam where the batch below writes
 * the same subject as its regular paper: seniors and juniors then write one question paper, on one day, together.
 * Only between neighbouring batches: their papers are on alternate days, so nobody has two papers in one session.
 */
const SHARED_PAPER_PLAN: readonly PlannedOutcome[] = [
  {
    admissionNo: admissionNoOf('CSE', 3), // Bharath Kumar
    subjectCode: 'CS2002',
    attempts: [
      { cycle: 2, result: 'FAIL', external: 20 },
      { cycle: 3, result: 'FAIL', external: 23 },
      { cycle: 4, result: 'PASS', external: 35 },
    ],
    why: "batch 2022's arrear, cleared with batch 2023 (its semester 2 paper)",
  },
  {
    admissionNo: admissionNoOf('ECE', 3, 2023), // Balaji Krishnan
    subjectCode: 'EC1002',
    attempts: [
      { cycle: 3, result: 'FAIL', external: 21 },
      { cycle: 4, result: 'FAIL', external: 24 },
      { cycle: 5, result: 'PASS', external: 37 },
    ],
    why: "batch 2023's arrear, cleared with batch 2024 (its semester 1 paper)",
  },
  {
    admissionNo: admissionNoOf('CSE', 3, 2024), // Gokul Nath
    subjectCode: 'CS1002',
    attempts: [
      { cycle: 5, result: 'FAIL', external: 19 },
      { cycle: 6, result: 'FAIL', external: 25 },
      { cycle: 7, result: 'PASS', external: 36 },
    ],
    why: "batch 2024's arrear, cleared with batch 2025 (its semester 1 paper)",
  },
];

/** The outcomes of the batches in the data set; the arrears between batches need a second batch. */
const PLAN: readonly PlannedOutcome[] = [...BATCH_2022_PLAN, ...(hasBatch(BATCH_YEAR + 1) ? SHARED_PAPER_PLAN : [])].filter((p) =>
  ALL_STUDENTS.some((s) => s.admissionNo === p.admissionNo),
);

/** The plan as the run expects it: with the absentee gap skipped, nothing is planned after an absence. */
export const PLANNED_OUTCOMES: readonly PlannedOutcome[] = SKIP_ABSENTEE_AB_CHECK
  ? PLAN.map((p) => {
      const absent = p.attempts.findIndex((a) => a.result === 'ABSENT');
      return absent < 0 ? p : { ...p, attempts: p.attempts.slice(0, absent + 1) };
    })
  : PLAN;

/** How well each student does, as a fraction of the maximum (the plan's only "randomness", fixed). */
const ABILITY: Record<string, number> = {
  [admissionNoOf('CSE', 1)]: 0.9, // Karthik Raja: distinction
  [admissionNoOf('CSE', 2)]: 0.86, // Anitha Devi: distinction
  [admissionNoOf('CSE', 3)]: 0.62, // Bharath Kumar: one arrear
  [admissionNoOf('CSE', 4)]: 0.78, // Divya Lakshmi: supplementary after semester 8
  [admissionNoOf('CSE', 5)]: 0.7, // Arun Prasad: one arrear (a lab)
  [admissionNoOf('CSE', 6)]: 0.75, // Meena Kumari: transferred and rejoined
  [admissionNoOf('ECE', 1)]: 0.8, // Suresh Babu: first class
  [admissionNoOf('ECE', 2)]: 0.88, // Priya Dharshini: distinction
  [admissionNoOf('ECE', 3)]: 0.64, // Naveen Kumar: absent once
  [admissionNoOf('ECE', 4)]: 0.72, // Gayathri Devi: failed twice
  [admissionNoOf('CSE', 7)]: 0.79, // Vasanth Kumar: lateral entry in semester 3

  [admissionNoOf('CSE', 1, 2023)]: 0.84, // Hari Prakash
  [admissionNoOf('CSE', 2, 2023)]: 0.91, // Kavya Shree
  [admissionNoOf('CSE', 3, 2023)]: 0.73, // Dinesh Kumar
  [admissionNoOf('CSE', 4, 2023)]: 0.8, // Abinaya Sri
  [admissionNoOf('CSE', 5, 2023)]: 0.76, // Manoj Prabhu: away for a year, rejoins with batch 2024
  [admissionNoOf('CSE', 6, 2023)]: 0.69, // Swathi Priya
  [admissionNoOf('ECE', 1, 2023)]: 0.77, // Vignesh Waran
  [admissionNoOf('ECE', 2, 2023)]: 0.89, // Janani Selvi
  [admissionNoOf('ECE', 3, 2023)]: 0.65, // Balaji Krishnan: failed twice
  [admissionNoOf('ECE', 4, 2023)]: 0.82, // Nithya Kala

  [admissionNoOf('CSE', 1, 2024)]: 0.71, // Praveen Raj
  [admissionNoOf('CSE', 2, 2024)]: 0.87, // Deepika Rani
  [admissionNoOf('CSE', 3, 2024)]: 0.63, // Gokul Nath: failed twice
  [admissionNoOf('CSE', 4, 2024)]: 0.92, // Ishwarya Lakshmi
  [admissionNoOf('CSE', 5, 2024)]: 0.74, // Surya Narayanan
  [admissionNoOf('CSE', 6, 2024)]: 0.81, // Monisha Devi
  [admissionNoOf('ECE', 1, 2024)]: 0.78, // Akash Selvan
  [admissionNoOf('ECE', 2, 2024)]: 0.85, // Revathi Sri
  [admissionNoOf('ECE', 3, 2024)]: 0.68, // Mukesh Babu
  [admissionNoOf('ECE', 4, 2024)]: 0.9, // Yamini Priya

  [admissionNoOf('CSE', 1, 2025)]: 0.79, // Naresh Kannan
  [admissionNoOf('CSE', 2, 2025)]: 0.88, // Bhavani Shree
  [admissionNoOf('CSE', 3, 2025)]: 0.7, // Tamil Selvan
  [admissionNoOf('CSE', 4, 2025)]: 0.93, // Keerthana Devi
  [admissionNoOf('CSE', 5, 2025)]: 0.75, // Rohit Krishna
  [admissionNoOf('CSE', 6, 2025)]: 0.83, // Oviya Sri
  [admissionNoOf('ECE', 1, 2025)]: 0.72, // Lokesh Waran
  [admissionNoOf('ECE', 2, 2025)]: 0.86, // Harini Priya
  [admissionNoOf('ECE', 3, 2025)]: 0.8, // Sanjay Vel
  [admissionNoOf('ECE', 4, 2025)]: 0.91, // Preethi Lakshmi
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A fixed wobble of -5..+5 percentage points per student and paper, so marks are not all alike. */
function wobble(student: StudentData, subject: SubjectData): number {
  const n = Number(student.admissionNo.slice(-3));
  return (((subject.serial * 7 + subject.semester * 3 + n * 5) % 11) - 5) / 100;
}

export const plannedOutcome = (admissionNo: string, subjectCode: string): PlannedOutcome | undefined =>
  PLANNED_OUTCOMES.find((p) => p.admissionNo === admissionNo && p.subjectCode === subjectCode);

/** The internal mark (out of internalMax). Always a pass: the planned failures are all in the end-semester exam. */
export function internalMark(admissionNo: string, subjectCode: string): number {
  const student = studentByAdmissionNo(admissionNo);
  const subject = subjectByCode(subjectCode);
  const fraction = clamp((ABILITY[admissionNo] ?? 0.75) + wobble(student, subject) + 0.04, 0.55, 0.98);
  return Math.max(subject.internalMin, Math.round(subject.internalMax * fraction));
}

/**
 * The external mark (out of externalMax) of one attempt, or 'ABSENT'. `cycle` is where it is written; a paper with no
 * planned outcome is written once, in the exam of its own semester, and passed.
 */
export function externalMark(admissionNo: string, subjectCode: string, cycle: AttemptCycle): number | 'ABSENT' {
  const planned = plannedOutcome(admissionNo, subjectCode)?.attempts.find((a) => a.cycle === cycle);
  if (planned) return planned.result === 'ABSENT' ? 'ABSENT' : (planned.external as number);
  const student = studentByAdmissionNo(admissionNo);
  const subject = subjectByCode(subjectCode);
  const fraction = clamp((ABILITY[admissionNo] ?? 0.75) + wobble(student, subject), 0.55, 0.97);
  const mark = Math.round(subject.externalMax * fraction);
  // Unplanned papers always pass, with the total passing too.
  const needTotal = subject.totalMin - internalMark(admissionNo, subjectCode);
  return Math.max(mark, subject.externalMin, needTotal);
}

/** The arrear papers a student carries into a cycle: failed or absent earlier and not yet passed. */
export function arrearsWrittenIn(cycle: AttemptCycle): { admissionNo: string; subjectCode: string }[] {
  return PLANNED_OUTCOMES.filter((p) => p.attempts.slice(1).some((a) => a.cycle === cycle)).map((p) => ({ admissionNo: p.admissionNo, subjectCode: p.subjectCode }));
}

/** Whether a paper is passed by the end of a cycle (its regular attempt counts from the exam of its own semester). */
export function passedBy(admissionNo: string, subjectCode: string, cycle: AttemptCycle): boolean {
  const order = (c: AttemptCycle) => (c === 'SUPPLEMENTARY' ? 9 : c);
  const planned = plannedOutcome(admissionNo, subjectCode);
  if (!planned) return firstExamOf(studentByAdmissionNo(admissionNo), subjectByCode(subjectCode).semester) <= order(cycle);
  return planned.attempts.some((a) => a.result === 'PASS' && order(a.cycle) <= order(cycle));
}
