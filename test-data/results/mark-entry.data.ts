import { BATCH_YEAR } from '../../config';
import { byNumber, byText, remember } from '../remember';
import { qpCodeOf } from '../exam-preparation/qp-codes.data';
import { expectedRollOf } from '../exam-preparation/nominal-roll.data';
import { EXAM_SETTINGS } from '../setup/exam-settings.data';
import { BATCH2022, BRANCH_CODE, BranchCode } from '../setup/programmes-branches.data';
import { SEMESTER_GRADE_SCHEME } from '../setup/semester-grades.data';
import { StudentData, batchAt, expectedRegisterNo } from '../setup/students.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';
import { AttemptCycle, SKIP_ABSENTEE_AB_CHECK, externalMark, internalMark } from './marks-plan.data';

/**
 * Mark Entry (RS-04, consolidated): the marks of an exam cycle for one batch and major, as on the mark sheet. In the app
 * marks come in only through an Excel upload: Export gives the sheet of the students and papers (with each answer
 * script's dummy number already filled in), CIA, OEX and VAL marks are filled in, and Upload checks every row against
 * the register number, registration, Q.P. code, dummy number and the subject's maxima. Nothing is saved unless every
 * row is correct.
 *
 * Scales: our subjects are imported without an "external valuation" maximum or an online exam, so VAL Max = CON Max =
 * ESE Max = the subject's externalMax and OEX Max = 0. The marks plan's external mark is therefore typed as the VAL Mark
 * unchanged, and ESE = VAL. CIA Mark is the plan's internal mark. An absence is typed as AB.
 */

/** What RES. shows: PASS, RA (re-appear) or AB (absent). */
export type SheetResult = 'PASS' | 'RA' | 'AB';

/** The special grades of Exam Settings > Special result grades. */
const SPECIAL = EXAM_SETTINGS.find((g) => g.group === 'Special result grades')?.values ?? {};
export const ABSENT_GRADE = String(SPECIAL['Absent in a subject'] ?? 'UA');
export const REAPPEAR_GRADE = String(SPECIAL['Re-appear in a subject'] ?? 'U');

/** One paper of one student in one cycle, with the marks the plan gives and what the app works out from them. */
export interface MarkLine {
  student: StudentData;
  registerNo: string;
  /** The batch whose sheet the line is on. */
  batch: number;
  branch: BranchCode;
  subject: SubjectData;
  qpCode: string;
  /** REGULAR in the subject's own semester; ARREAR for a retake (the sheet shows "(A)" after the code). */
  kind: 'REGULAR' | 'ARREAR';
  /** CIA Mark, out of internalMax. */
  cia: number;
  /** The ESE mark the plan gives (out of externalMax), or AB. */
  val: number | 'AB';
  /** VAL Mark as entered and shown: the script's total out of valuedOutOf (100), converted to `val` by the app; or AB. */
  valMark: number | 'AB';
  /** ESE Mark (= VAL here) and TOT Mark; null when absent. */
  ese: number | null;
  total: number | null;
  result: SheetResult;
  grade: string;
  gradePoint: number;
}

/** What a paper is valued out of: the app's default, 100, unless the ESE maximum is larger (defaultValuationMax). */
export const VALUATION_MAX = 100;
export const valuedOutOf = (subject: Pick<SubjectData, 'externalMax'>): number => Math.max(VALUATION_MAX, subject.externalMax);

/** VAL converted to the ESE maximum as the app does it (convertToEse: rounded half up). */
export const toEse = (val: number, subject: Pick<SubjectData, 'externalMax'>): number => {
  const max = valuedOutOf(subject);
  return max === subject.externalMax ? val : Math.floor((val * subject.externalMax) / max + 0.5 + 1e-9);
};

/**
 * The VAL mark (out of 100) that converts back to the plan's ESE mark (out of the subject's externalMax): the nearest
 * whole mark, which is always within 0.3 of the plan's mark once converted, so it rounds back to it exactly.
 */
export function valuationMarkOf(ese: number, subject: Pick<SubjectData, 'externalMax' | 'code'>): number {
  const val = Math.round((ese * valuedOutOf(subject)) / subject.externalMax);
  if (toEse(val, subject) !== ese) throw new Error(`No VAL mark of ${subject.code} converts to ${ese}`);
  return val;
}

/** Total, result, grade and grade point as the app works them out (computeResult in @ems/shared). */
export function outcomeOf(subject: SubjectData, cia: number, val: number | 'AB', moderation = 0): Pick<MarkLine, 'ese' | 'total' | 'result' | 'grade' | 'gradePoint'> {
  if (val === 'AB') return { ese: null, total: null, result: 'AB', grade: ABSENT_GRADE, gradePoint: 0 };
  const ese = val + moderation;
  const total = cia + ese;
  const passed = cia >= subject.internalMin && ese >= subject.externalMin && total >= subject.totalMin;
  if (!passed) return { ese: val, total, result: 'RA', grade: REAPPEAR_GRADE, gradePoint: 0 };
  const band = SEMESTER_GRADE_SCHEME.bands.find((b) => total >= Number(b['Marks from']) && total <= Number(b['Marks to']));
  return { ese: val, total, result: 'PASS', grade: String(band?.Grade ?? ''), gradePoint: Number(band?.['Grade point'] ?? 0) };
}

function lineOf(student: StudentData, batch: number, subject: SubjectData, attempt: AttemptCycle, kind: MarkLine['kind']): MarkLine {
  const cia = internalMark(student.admissionNo, subject.code);
  const external = externalMark(student.admissionNo, subject.code, attempt);
  const val = external === 'ABSENT' ? 'AB' : external;
  return {
    student,
    registerNo: expectedRegisterNo(student),
    batch,
    branch: student.branch,
    subject,
    qpCode: qpCodeOf(subject, attempt),
    kind,
    cia,
    val,
    valMark: val === 'AB' ? 'AB' : valuationMarkOf(val, subject),
    ...outcomeOf(subject, cia, val),
  };
}

/**
 * Every paper a batch's branch writes in a cycle, in the order the screen lists them (Q.P. code, subject code, register
 * number): each student's regular subjects of the semester (none in the supplementary exam) and the arrears the plan
 * carries into the cycle (the app puts every pending arrear on the next cycle's roll by itself).
 */
export function markLinesOf(branch: BranchCode, attempt: AttemptCycle, batch: number = BATCH_YEAR): MarkLine[] {
  return remember(sheets, `${branch} ${attempt} ${batch}`, () => {
    const roll = expectedRollOf(branch, attempt, batch);
    const regular = roll.flatMap((l) => (l.papersTicked ? l.papers : []).map((code) => lineOf(l.student, batch, subjectByCode(code), attempt, 'REGULAR')));
    const arrears = roll.flatMap((l) => l.arrears.map((subject) => lineOf(l.student, batch, subject, attempt, 'ARREAR')));
    return [...regular, ...arrears].sort((a, b) => byText(a.qpCode, b.qpCode) || byText(a.subject.code, b.subject.code) || byNumber(a.registerNo, b.registerNo));
  });
}
const sheets = new Map<string, MarkLine[]>();

/** Both branches' papers of a batch in a cycle. */
export const markLinesOfCycle = (attempt: AttemptCycle, batch: number = BATCH_YEAR): MarkLine[] => (['CSE', 'ECE'] as const).flatMap((b) => markLinesOf(b, attempt, batch));

/**
 * Whether the line's student moves to another batch later (a rejoin). The app lists only the students who are of the batch
 * today, so the lines of someone who has moved disappear from the past sheets of the batch they left.
 */
export const movesLater = (l: Pick<MarkLine, 'student' | 'batch'>): boolean => batchAt(l.student, Number.MAX_SAFE_INTEGER) !== l.batch;

/** The lines still on a past sheet once its movers have moved; the same lines when nobody of the sheet moves. */
export const linesAfterMoves = (lines: readonly MarkLine[]): MarkLine[] => lines.filter((l) => !movesLater(l));

/** The absentee gap switch lives with the marks plan (SKIP_ABSENTEE_AB_CHECK); re-exported for the page objects. */
export { SKIP_ABSENTEE_AB_CHECK };

/** A planned absentee whose result the app left blank (the known gap above), accepted while the check is skipped. */
export const isBlankAbsentee = (l: Pick<MarkLine, 'valMark'>, result: string): boolean =>
  SKIP_ABSENTEE_AB_CHECK && l.valMark === 'AB' && result === '';

/**
 * The line above Final Mark Review once every result is in and finalized: "N papers · P pass · R RA · A absent · 0 without
 * marks · N finalized." `blank` planned absentees the app left without a result (known gap) count as without marks.
 */
export function markSummary(lines: MarkLine[], blank = 0): string {
  const count = (r: SheetResult) => lines.filter((l) => l.result === r).length;
  return `${lines.length} papers · ${count('PASS')} pass · ${count('RA')} RA · ${count('AB') - blank} absent · ${blank} without marks · ${lines.length - blank} finalized.`;
}

/** The Major column of the sheet: the branch code. */
export const majorOf = (branch: BranchCode): string => BRANCH_CODE[branch];

export const branchNameOf = (branch: BranchCode): string => BATCH2022.branches[branch === 'CSE' ? 0 : 1].name;

/** The file Export downloads: "mark-sheet-<batch>-<branch name as a slug>[-<Q.P. code>].xlsx". */
export const markSheetFileName = (branch: BranchCode, qpCode = ''): string =>
  `mark-sheet-${BATCH2022.year}-${branchNameOf(branch).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}${qpCode ? `-${qpCode}` : ''}.xlsx`;

/** The columns of the mark sheet, in order (Export writes them; Upload needs every one). */
export const MARK_SHEET_HEADINGS = [
  'S.No', 'Dummy Number', 'Register Number', 'Batch', 'Major', 'Q.P.Code', 'Sub.Code', 'CR.', 'CIA Max', 'CIA Min', 'CIA Mark',
  'ESE Max', 'ESE Min', 'OEX Max', 'OEX Mark', 'VAL Max', 'VAL Mark', 'CON Max', 'CON Mark', 'TOT Max', 'TOT Min', 'ESE Mark',
  'TOT Mark', 'RES.', 'GR.', 'G.P.', 'SEM', 'Student Name',
] as const;
export type MarkSheetHeading = (typeof MARK_SHEET_HEADINGS)[number];

/** The headings of Final Mark Review's table: the sheet without Student Name, then Final (✓ once finalized). */
export const MARK_TABLE_HEADINGS = [...MARK_SHEET_HEADINGS.filter((h) => h !== 'Student Name'), 'Final'] as const;

/** The app's wording on the Mark Entry screen and in its upload check. */
export const MARK_ENTRY_TEXT = {
  uploadTitle: 'Upload mark sheet',
  noun: 'marks',
  published: 'The results of this exam cycle are published, so marks cannot be uploaded. Unpublish them under Setup → Result Publication first.',
  noArrears: "No students of this batch and major are registered for arrear papers on this cycle's nominal roll.",
  howTo: 'Export the sheet, fill in CIA, OEX and VAL marks, then Upload it. Nothing is saved unless every row is correct.',
  notSaved: (bad: number, total: number) =>
    `${bad} of ${total} rows have problems. ${total - bad} are correct. Nothing has been saved yet: fix the rows below and upload the sheet again.`,
  valAboveMax: (val: number, max: number) => `VAL Mark ${val} is above VAL Max ${max}.`,
  ciaAboveMax: (cia: number, max: number) => `CIA Mark ${cia} is above CIA Max ${max}.`,
  valEmpty: 'VAL Mark is empty. Enter the valuation mark, AB (absent) or WH (withheld).',
  valNotMark: (text: string) => `VAL Mark "${text}" is not a mark. Enter a number, AB or WH.`,
  wrongDummy: (dummy: number, registerNo: string, qpCode: string, owner: string) =>
    `Dummy Number ${dummy} is not the one given to ${registerNo} for ${qpCode} (it is ${owner}'s). The marks may be on the wrong line.`,
  wrongMaximum: (heading: string, got: number, expected: number, code: string) => `${heading} is ${got} here, but ${expected} for ${code}.`,
  wrongResult: (got: string, worksOut: string) => `RES. is ${got} here, but works out to ${worksOut}.`,
  notOnRoll: (registerNo: string, branch: BranchCode) => `${registerNo} is not on the nominal roll of this exam cycle for batch ${BATCH2022.year}, ${majorOf(branch)}.`,
  otherBranch: (registerNo: string, other: BranchCode) =>
    `${registerNo} is a student of batch ${BATCH2022.year}, ${majorOf(other)}, not of the batch and major chosen on the screen.`,
  missingColumns: (columns: string) => `The sheet "Marks" is missing these columns: ${columns}. Use the sheet from Export or the template.`,
} as const;

/** A mark that is valid for a paper but differs from the plan, for "nothing is saved" checks. */
export const otherValidVal = (line: MarkLine): number => {
  const val = line.val === 'AB' ? line.subject.externalMin : line.val;
  return val >= line.subject.externalMax ? val - 1 : val + 1;
};

/** Final Mark Review's wording, for its module spec (tests/results/03-final-mark-review.spec.ts). */
export const FINAL_REVIEW_TEXT = {
  published: 'The results of this exam cycle are published, so these marks can no longer change.',
  /** Update's hover text while nothing shown can be finalized (RS-04-R4, R5). */
  nothingToFinalize: 'Nothing to finalize: every result shown is finalized or still waiting for marks',
  publishedTitle: 'The results of this exam cycle are published',
} as const;
