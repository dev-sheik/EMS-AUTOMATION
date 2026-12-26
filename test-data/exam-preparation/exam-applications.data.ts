import { BATCH_YEAR } from '../../config';
import { batchSemester } from '../setup/batches.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { ExamCycleData } from '../setup/exam-settings.data';
import { SubjectData } from '../setup/subjects.data';
import { RollLine, expectedRoll, regularSubjects } from './nominal-roll.data';

/**
 * Exam Application Forms (EP-03): one printed application per student of a cycle, batch and branch, worked out by the
 * app from the saved nominal roll and the fees. Nothing is entered on this screen; it is checked against the roll.
 *
 * What a form charges (regular papers, ordinary admission quota):
 *  - each paper's own exam fee (Setup > Subjects), grouped as theory, practical, and project / viva voce;
 *  - the level's application fee and semester marksheet fee, once (Setup > Programmes & Branches);
 *  - in the final semester also the consolidated marksheet and university certificates fees.
 * A level fee that is not set counts as zero, and the screen warns about it.
 */

const LEVEL = BATCH2022.level;
const levelFee = (label: string): number | null => (LEVEL.fees as Record<string, number>)[label] ?? null;

/** The level fees a regular form charges, by the label the warning uses, and whether the data set sets them. */
const FORM_LEVEL_FEES = ['Application fee', 'Semester marksheet fee'] as const;
const FINAL_SEMESTER_FEES = ['Consolidated marksheet fee', 'University certificates fee'] as const;

/** One "Fee payment particulars" group of the regular part: number of papers and their fees. */
export interface FeeCount {
  papers: number;
  amount: number;
}

export interface ApplicationExpectation {
  line: RollLine;
  /** Course lines in the order printed: semester, F (first appearance), code, title in capitals. */
  courses: { semester: number; appearance: 'F' | 'R'; code: string; title: string }[];
  theory: FeeCount;
  practical: FeeCount;
  /** Soft skill training / project / viva voce. */
  project: FeeCount;
  applicationFee: number;
  /** Part A: regular papers and the level fees. */
  subtotalRegular: number;
  /** Part B: arrear papers at their arrear fees, by category. */
  arrearTheory: FeeCount;
  arrearPractical: FeeCount;
  subtotalArrear: number;
  /** (A) + (B). */
  total: number;
}

const groupOf = (subjects: SubjectData[], category: SubjectData['category'], fee: 'examFee' | 'arrearFee' = 'examFee'): FeeCount => {
  const list = subjects.filter((s) => s.category === category);
  return { papers: list.length, amount: list.reduce((n, s) => n + s[fee], 0) };
};

/** Every form of a batch's branch for an end-semester exam, in the order the student list shows them. */
export function expectedApplications(branch: BranchCode, exam: number, batch: number = BATCH_YEAR): ApplicationExpectation[] {
  const semester = batchSemester(batch, exam);
  const papers = regularSubjects(branch, semester);
  const theory = groupOf(papers, 'Theory');
  const practical = groupOf(papers, 'Practical');
  const project = groupOf(papers, 'Project / viva voce');
  const finalSemester = semester === LEVEL.semesters;
  const levelFees = [...FORM_LEVEL_FEES, ...(finalSemester ? FINAL_SEMESTER_FEES : [])].reduce((n, label) => n + (levelFee(label) ?? 0), 0);
  const subtotalRegular = theory.amount + practical.amount + project.amount + levelFees;
  return expectedRoll(branch, exam, batch).map((line) => {
    const arrearTheory = groupOf(line.arrears, 'Theory', 'arrearFee');
    const arrearPractical = groupOf(line.arrears, 'Practical', 'arrearFee');
    const subtotalArrear = arrearTheory.amount + arrearPractical.amount + groupOf(line.arrears, 'Project / viva voce', 'arrearFee').amount;
    return {
      line,
      courses: [
        ...papers.map((s) => ({ semester: s.semester, appearance: 'F' as const, code: s.code, title: s.name.toUpperCase() })),
        ...line.arrears.map((s) => ({ semester: s.semester, appearance: 'R' as const, code: s.code, title: s.name.toUpperCase() })),
      ],
      theory,
      practical,
      project,
      applicationFee: levelFee('Application fee') ?? 0,
      subtotalRegular,
      arrearTheory,
      arrearPractical,
      subtotalArrear,
      total: subtotalRegular + subtotalArrear,
    };
  });
}

/** The warnings the screen shows for level fees the data set does not set, which count as zero on the forms. */
export function expectedFeeWarnings(semester: number): string[] {
  const labels = [...FORM_LEVEL_FEES, ...(semester === LEVEL.semesters ? FINAL_SEMESTER_FEES : [])];
  return labels.filter((l) => levelFee(l) === null).map((l) => `${l} is not set for ${LEVEL.name}: it counts as zero on the forms.`);
}

const SEMESTER_WORDS = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH'];
/** 1 -> "FIRST", as the form prints the regular semester. */
export const semesterWord = (n: number): string => SEMESTER_WORDS[n - 1] ?? String(n);

/**
 * The form's heading. The app prints the cycle's year, which for an Even cycle is the academic year the exam belongs
 * to, not the calendar year it is held in (see CLAUDE.md findings); this mirrors the app for semester 1 (Odd).
 */
export const applicationTitle = (cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): string =>
  `APPLICATION FOR THE ${cycle.term === 'End semester' ? 'END SEMESTER' : 'SUPPLEMENTARY'} EXAMINATION - ${cycle.semester === 'Odd' ? 'NOVEMBER/DECEMBER' : 'APRIL/MAY'} - ${cycle.year}`;

/** The cycle as the Exam cycle drop-down labels it: "2022 · Odd semester · End semester". */
export const cycleOptionLabel = (cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): string =>
  `${cycle.year} · ${cycle.semester} semester · ${cycle.term}`;

/** Money as the student list shows it: always two decimals (1250 -> "1,250.00"). */
export const rupees2 = (n: number): string => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** An amount as the printed form shows it: whole numbers plain, nothing to pay as "--". */
export const formAmount = (n: number | null): string => (n === null || n === 0 ? '--' : Number.isInteger(n) ? String(n) : n.toFixed(2));
