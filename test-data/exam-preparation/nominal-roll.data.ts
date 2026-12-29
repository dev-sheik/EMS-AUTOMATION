import { BATCH_YEAR } from '../../config';
import { byText, remember } from '../remember';
import { batchSemester, isBatchInExam } from '../setup/batches.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { StudentData, classOf, expectedRegisterNo } from '../setup/students.data';
import { SubjectData, subjectByCode, subjectsOfSemester } from '../setup/subjects.data';
import { AttemptCycle, arrearsWrittenIn } from '../results/marks-plan.data';

/**
 * Nominal Roll (EP-01): for an exam cycle, batch and branch, which subjects each student registers for.
 *
 * In a real college the roll is built at the start of every semester's exam: "Auto" puts each student on the regular
 * (Common) subjects of their semester, the roll is checked and saved. Electives (Optional subjects) are not put on by
 * Auto; a student adds them as improvement / additional courses. Everything below is worked out from the curriculum and
 * student data, so the same data serves every exam and every batch: each batch and branch has a roll of its own.
 */

/** One student's line on the saved roll. */
export interface RollLine {
  student: StudentData;
  registerNo: string;
  semester: number;
  /** The codes in the paper columns (Paper 1, Paper 2 ...): the regular subjects of the semester, in serial order. */
  papers: string[];
  /**
   * Whether those papers are ticked: always in an end-semester exam. A supplementary exam shows the same columns (the
   * semester's own subjects) but ticks none: it registers arrears only.
   */
  papersTicked: boolean;
  /** Arrear papers (failed or absent at an earlier exam), on lines of their own under the student. */
  arrears: SubjectData[];
  /** Number of registrations (the "Subjects" column). */
  subjects: number;
  /** Fees payable: each paper's exam fee (its arrear fee for an arrear paper, Setup > Subjects) plus the application fee, once. */
  fee: number;
}

export const APPLICATION_FEE = BATCH2022.level.fees['Application fee'];

/** The regular (Common) subjects of a branch's semester: what Auto registers every student for. */
export const regularSubjects = (branch: BranchCode, semester: number): SubjectData[] =>
  subjectsOfSemester(branch, semester).filter((s) => s.type === 'Common');

/** The electives (Optional subjects) of a branch's semester, which Auto leaves off. */
export const electives = (branch: BranchCode, semester: number): SubjectData[] =>
  subjectsOfSemester(branch, semester).filter((s) => s.type === 'Optional');

/**
 * The roll Auto builds for a batch's branch in an exam (for batch 2022 the exam number is its semester), in the order the
 * screen lists it (section, roll number, admission number). The whole class is on it: the semester-7 transfer and rejoin
 * keep Meena Kumari on batch 2022's CSE roll from semester 7, and she was on the rolls of semesters 1 to 6 because the
 * moves are recorded only when semester 7 starts. A batch that does not study at the time of the exam has no roll.
 */
export function expectedRoll(branch: BranchCode, exam: number, batch: number = BATCH_YEAR): RollLine[] {
  if (!isBatchInExam(batch, exam)) return [];
  return remember(rolls, `${branch} ${exam} ${batch}`, () => {
    const semester = batchSemester(batch, exam);
    const regular = regularSubjects(branch, semester);
    const regularFee = regular.reduce((n, s) => n + s.examFee, 0);
    return classOf(branch, batch, semester)
      .sort((a, b) => byText(a.section, b.section) || byText(a.rollNo, b.rollNo) || byText(a.admissionNo, b.admissionNo))
      .map((student) => {
        const arrears = arrearPapersOf(student.admissionNo, exam);
        return {
          student,
          registerNo: expectedRegisterNo(student),
          semester,
          papers: regular.map((s) => s.code),
          papersTicked: true,
          arrears,
          subjects: regular.length + arrears.length,
          fee: regularFee + arrears.reduce((n, s) => n + s.arrearFee, 0) + APPLICATION_FEE,
        };
      });
  });
}
const rolls = new Map<string, RollLine[]>();

/**
 * The arrears a student writes at an exam, from the marks plan: the app puts every paper failed (or missed) at the
 * previous exam on the next roll by itself, and Auto keeps them.
 */
export const arrearPapersOf = (admissionNo: string, exam: AttemptCycle): SubjectData[] =>
  arrearsWrittenIn(exam)
    .filter((a) => a.admissionNo === admissionNo)
    .map((a) => subjectByCode(a.subjectCode))
    .sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));

/** The semester the batch is in during the supplementary exam after semester 8 (same academic year and half). */
export const SUPPLEMENTARY_SEMESTER = 8;

/**
 * The roll Auto builds for a branch in the supplementary exam after semester 8: every student of the branch is on it,
 * in semester 8, with semester 8's own subjects in the paper columns left unticked, and only the arrears the marks plan
 * retakes there registered. The application fee is charged only to a student who registers for something
 * (`rollStudentFees` in @ems/shared), so a branch with no arrears has a roll of students with nothing to pay.
 */
export function expectedSupplementaryRoll(branch: BranchCode): RollLine[] {
  return expectedRoll(branch, SUPPLEMENTARY_SEMESTER).map((line) => {
    const arrears = arrearPapersOf(line.student.admissionNo, 'SUPPLEMENTARY');
    const fees = arrears.reduce((n, s) => n + s.arrearFee, 0);
    return { ...line, papersTicked: false, arrears, subjects: arrears.length, fee: arrears.length > 0 ? fees + APPLICATION_FEE : 0 };
  });
}

/** The roll of a batch's branch in a cycle: an end-semester exam, or the supplementary one (the graduating batch only). */
export const expectedRollOf = (branch: BranchCode, attempt: AttemptCycle, batch: number = BATCH_YEAR): RollLine[] =>
  attempt === 'SUPPLEMENTARY' ? expectedSupplementaryRoll(branch) : expectedRoll(branch, attempt, batch);

/** What the line above the roll says: "N students · M registrations · fees payable Rs. X". */
export function rollSummary(branch: BranchCode, attempt: AttemptCycle, batch: number = BATCH_YEAR): { students: number; registrations: number; fees: number } {
  const roll = expectedRollOf(branch, attempt, batch);
  return {
    students: roll.length,
    registrations: roll.reduce((n, l) => n + l.subjects, 0),
    fees: roll.reduce((n, l) => n + l.fee, 0),
  };
}

/** Money as the screen shows it (Indian grouping, no needless decimals): 7500 -> "7,500". */
export const rupees = (n: number): string => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** The registration rules the roll's Options dialog shows: the same values as Exam Settings > Registration. */
export const ROLL_OPTIONS = { additionalCoursesPerSemester: 2, enrolMandatorily: true } as const;
