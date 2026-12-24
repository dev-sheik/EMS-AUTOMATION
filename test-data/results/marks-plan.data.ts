import { STUDENTS, StudentData, admissionNoOf } from '../setup/students.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';

/**
 * The marks plan of batch 2022: what every student scores in every paper and attempt, so each run of the whole life of
 * the batch ends in the same results, arrears and classification. Every results module reads its marks from here.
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

/** Where an attempt is written: the end-semester cycle of a semester (1–8), or the supplementary exam after semester 8. */
export type AttemptCycle = number | 'SUPPLEMENTARY';

export interface PlannedOutcome {
  admissionNo: string;
  subjectCode: string;
  /** Each attempt in order; the first is the regular one, in the subject's own semester. */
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

const PLAN: readonly PlannedOutcome[] = [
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
    why: 'a repeated failure: failed in semester 5 and again as an arrear in semester 6, cleared in semester 7',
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
  const student = STUDENTS.find((s) => s.admissionNo === admissionNo) as StudentData;
  const subject = subjectByCode(subjectCode);
  const fraction = clamp((ABILITY[admissionNo] ?? 0.75) + wobble(student, subject) + 0.04, 0.55, 0.98);
  return Math.max(subject.internalMin, Math.round(subject.internalMax * fraction));
}

/**
 * The external mark (out of externalMax) of one attempt, or 'ABSENT'. `cycle` is where it is written; a paper with no
 * planned outcome is written once, in its own semester, and passed.
 */
export function externalMark(admissionNo: string, subjectCode: string, cycle: AttemptCycle): number | 'ABSENT' {
  const planned = plannedOutcome(admissionNo, subjectCode)?.attempts.find((a) => a.cycle === cycle);
  if (planned) return planned.result === 'ABSENT' ? 'ABSENT' : (planned.external as number);
  const student = STUDENTS.find((s) => s.admissionNo === admissionNo) as StudentData;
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

/** Whether a paper is passed by the end of a cycle (its regular attempt counts from its own semester). */
export function passedBy(admissionNo: string, subjectCode: string, cycle: AttemptCycle): boolean {
  const order = (c: AttemptCycle) => (c === 'SUPPLEMENTARY' ? 9 : c);
  const planned = plannedOutcome(admissionNo, subjectCode);
  if (!planned) return subjectByCode(subjectCode).semester <= order(cycle);
  return planned.attempts.some((a) => a.result === 'PASS' && order(a.cycle) <= order(cycle));
}
