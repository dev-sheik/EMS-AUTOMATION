import { BATCH_YEAR, CLASS_SIZE } from '../../config';
import { byText, remember } from '../remember';
import { ExamNo, hasBatch } from '../setup/batches.data';
import { ALL_STUDENTS, LATERAL_SERIAL, StudentData, admissionNoOf, firstExamOf, studentByAdmissionNo } from '../setup/students.data';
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
 * failures below make arrears, a repeat failure and a supplementary examination happen for real. In a full class
 * (CLASS_SIZE) more students fail the same papers, see CLASS_FAILURES.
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
const NAMED_PLAN: readonly PlannedOutcome[] = [...BATCH_2022_PLAN, ...(hasBatch(BATCH_YEAR + 1) ? SHARED_PAPER_PLAN : [])].filter((p) =>
  ALL_STUDENTS.some((s) => s.admissionNo === p.admissionNo),
);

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
  [admissionNoOf('CSE', LATERAL_SERIAL)]: 0.79, // Vasanth Kumar: lateral entry in semester 3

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

/** A fixed number from 0 up to 1 for a student who fills up a class; `step` gives the same student another one. */
const draw = (s: StudentData, step: number): number => ((Number(s.rollNo) * step + s.batch * 11 + (s.branch === 'CSE' ? 0 : 29)) % 101) / 101;

/** The ability of a named student is written above; the rest of a class spreads from weak to very good, most in the middle. */
const abilityOf = (s: StudentData): number => (s.classmate ? 0.58 + (0.34 * (draw(s, 37) + draw(s, 54))) / 2 : ABILITY[s.admissionNo] ?? 0.75);

/**
 * In a full class the paper of every planned failure is failed by more students: the weakest of the class (about 11 in
 * 100 for a written paper, 3 for a laboratory), each in one paper only. The papers with arrears stay the same few, so
 * the exams keep their shape, but an arrear paper has a real number of writers. Most clear it at the next exam. Where
 * the named student fails twice every third one does too, and clears it with the batch below. Only the named student goes
 * to the supplementary exam. Nobody but Naveen Kumar is absent, as the app has no result for an absentee yet.
 */
const CLASS_FAILURES: readonly PlannedOutcome[] = NAMED_PLAN.filter((p) => p.attempts[0]?.result === 'FAIL').flatMap((plan, _, plans) => {
  const { branch, batch } = studentByAdmissionNo(plan.admissionNo);
  const subject = subjectByCode(plan.subjectCode);
  const sameClass = plans.filter((p) => studentByAdmissionNo(p.admissionNo).branch === branch && studentByAdmissionNo(p.admissionNo).batch === batch);
  const weakest = ALL_STUDENTS.filter((s) => s.classmate && s.branch === branch && s.batch === batch).sort((a, b) => abilityOf(a) - abilityOf(b) || byText(a.admissionNo, b.admissionNo));
  const failing = Math.round(CLASS_SIZE * (subject.category === 'Theory' ? 0.11 : 0.03));
  const [first, second, third] = plan.attempts.map((a) => a.cycle) as [AttemptCycle, AttemptCycle, AttemptCycle | undefined];
  return Array.from({ length: failing }, (_n, i) => weakest[sameClass.indexOf(plan) + sameClass.length * i])
    .filter((s): s is StudentData => s !== undefined)
    .map((s, i): PlannedOutcome => {
      const fail = Math.round(subject.externalMax * (0.24 + 0.22 * draw(s, 71)));
      const again = Math.min(subject.externalMin - 1, fail + 2);
      const pass = Math.max(Math.round(subject.externalMax * (0.55 + 0.14 * draw(s, 23))), subject.totalMin - internalMark(s.admissionNo, subject.code));
      const twice = third !== undefined && third !== 'SUPPLEMENTARY' && i % 3 === 2;
      return {
        admissionNo: s.admissionNo,
        subjectCode: subject.code,
        attempts: [
          { cycle: first, result: 'FAIL', external: fail },
          ...(twice ? [{ cycle: second, result: 'FAIL' as const, external: again }, { cycle: third, result: 'PASS' as const, external: pass }] : [{ cycle: second, result: 'PASS' as const, external: pass }]),
        ],
        why: twice ? 'one of the class who fail the paper twice' : 'one of the class who fail the paper and clear it at the next exam',
      };
    });
});

/** The plan as the run expects it: with the absentee gap skipped, nothing is planned after an absence. */
export const PLANNED_OUTCOMES: readonly PlannedOutcome[] = [...NAMED_PLAN, ...CLASS_FAILURES].map((p) => {
  const absent = p.attempts.findIndex((a) => a.result === 'ABSENT');
  return SKIP_ABSENTEE_AB_CHECK && absent >= 0 ? { ...p, attempts: p.attempts.slice(0, absent + 1) } : p;
});

/** A fixed wobble of -5..+5 percentage points per student and paper, so marks are not all alike. */
function wobble(student: StudentData, subject: SubjectData): number {
  const n = Number(student.admissionNo.slice(-3));
  return (((subject.serial * 7 + subject.semester * 3 + n * 5) % 11) - 5) / 100;
}

const outcomes = new Map(PLANNED_OUTCOMES.map((p) => [`${p.admissionNo} ${p.subjectCode}`, p]));
export const plannedOutcome = (admissionNo: string, subjectCode: string): PlannedOutcome | undefined => outcomes.get(`${admissionNo} ${subjectCode}`);

/** The internal mark (out of internalMax). Always a pass: the planned failures are all in the end-semester exam. */
export function internalMark(admissionNo: string, subjectCode: string): number {
  const student = studentByAdmissionNo(admissionNo);
  const subject = subjectByCode(subjectCode);
  const fraction = clamp(abilityOf(student) + wobble(student, subject) + 0.04, 0.55, 0.98);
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
  const fraction = clamp(abilityOf(student) + wobble(student, subject), 0.55, 0.97);
  const mark = Math.round(subject.externalMax * fraction);
  // Unplanned papers always pass, with the total passing too.
  const needTotal = subject.totalMin - internalMark(admissionNo, subjectCode);
  return Math.max(mark, subject.externalMin, needTotal);
}

/** The arrear papers a student carries into a cycle: failed or absent earlier and not yet passed. */
export function arrearsWrittenIn(cycle: AttemptCycle): { admissionNo: string; subjectCode: string }[] {
  return remember(arrears, String(cycle), () =>
    PLANNED_OUTCOMES.filter((p) => p.attempts.slice(1).some((a) => a.cycle === cycle)).map((p) => ({ admissionNo: p.admissionNo, subjectCode: p.subjectCode })),
  );
}
const arrears = new Map<string, { admissionNo: string; subjectCode: string }[]>();

/** Whether a paper is passed by the end of a cycle (its regular attempt counts from the exam of its own semester). */
export function passedBy(admissionNo: string, subjectCode: string, cycle: AttemptCycle): boolean {
  const order = (c: AttemptCycle) => (c === 'SUPPLEMENTARY' ? 9 : c);
  const planned = plannedOutcome(admissionNo, subjectCode);
  if (!planned) return firstExamOf(studentByAdmissionNo(admissionNo), subjectByCode(subjectCode).semester) <= order(cycle);
  return planned.attempts.some((a) => a.result === 'PASS' && order(a.cycle) <= order(cycle));
}
