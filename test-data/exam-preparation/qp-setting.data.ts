import { ExamCycleData, cycleOfSemester } from '../setup/exam-settings.data';
import { BATCH2022, BRANCH_CODE, BranchCode } from '../setup/programmes-branches.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SubjectData } from '../setup/subjects.data';
import { examStartDate, shortDate } from './exam-timetable.data';
import { expectedQpLines } from './qp-codes.data';

/**
 * Question Paper Setting & Receipts (EP-05): for each question paper of an exam cycle, who was asked to set it (a request
 * letter for one set of the paper), when it was due, when it came back and whether it was used.
 *
 * How batch 2022's college does it, every semester:
 *  - only the written (theory) papers are sent out to be set; laboratory and project examinations are set by the
 *    examiners on the day from the lab manual, so they get no request (they stay "not yet received" on the screen);
 *  - each written paper gets one request, set A, to the department's question paper setter (the staff with the
 *    "Q.P. setting" preference): Dr. A. Ramesh Kumar for CSE papers, Dr. P. Murugesan for ECE papers;
 *  - the setter is asked for 2 sets with 1 scheme of valuation, out of 100 marks, no translation;
 *  - the request goes 8 weeks before the exams start, is due 4 weeks before, comes back 3 days before it is due, and
 *    the paper is used in the exam.
 * Reference numbers are typed (the app's own is a random number, which a re-run could not check): COE/QPS/<exam>/<subject>.
 */

/** The exam a letter belongs to, as the reference numbers write it: ND22 = NOV/DEC 2022, AM23 = APR/MAY 2023. */
export function cycleTag(cycle: Pick<ExamCycleData, 'year' | 'semester'>): string {
  const odd = cycle.semester === 'Odd';
  return `${odd ? 'ND' : 'AM'}${String(odd ? cycle.year : cycle.year + 1).slice(2)}`;
}

const addDays = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** One question paper as the screen lists it (subjects of different codes never share a paper in this data set). */
export interface QpPaperData {
  subject: SubjectData;
  branch: BranchCode;
  qpCode: string;
}

/**
 * The papers of an exam's cycle: every subject on its nominal rolls with its Q.P. code. Taken from the Q.P. code
 * assignment's lines, so arrear papers are here too; a paper two batches write is set once.
 */
export function qpPapersOfSemester(semester: number): QpPaperData[] {
  const seen = new Set<string>();
  return expectedQpLines(semester)
    .filter((l) => (seen.has(l.subject.code) ? false : (seen.add(l.subject.code), true)))
    .map((l) => ({ subject: l.subject, branch: l.subject.branch, qpCode: l.qpCode }));
}

/** Papers sent out to a setter: the written ones. */
export const needsSetter = (subject: Pick<SubjectData, 'category'>): boolean => subject.category === 'Theory';

/** Staff code of each department's question paper setter (Setup > Staff, "Q.P. setting UG"). */
export const QP_SETTER_CODE: Record<BranchCode, string> = { CSE: 'STF001', ECE: 'STF003' };

export type QpUsageLabel = 'Used' | 'Not used' | 'Not decided';
/** The values behind the "Used in the exam?" options. */
export const QP_USAGE_VALUE: Record<QpUsageLabel, string> = { Used: 'USED', 'Not used': 'NOT_USED', 'Not decided': '' };

export interface QpRequestData {
  paper: QpPaperData;
  setName: string;
  setter: StaffData;
  refNo: string;
  /** yyyy-mm-dd; '' when not given. */
  letterDate: string;
  expectedDate: string;
  receivedDate: string;
  maxMarks: number;
  setCount: number;
  schemeCount: number;
  translation: boolean;
  usage: QpUsageLabel;
  remarks: string;
}

/** Every request of a semester's cycle, in the order the screen lists the papers. */
export function qpRequestsOfSemester(semester: number): QpRequestData[] {
  const tag = cycleTag(cycleOfSemester(semester));
  const start = examStartDate(semester);
  return qpPapersOfSemester(semester)
    .filter((p) => needsSetter(p.subject))
    .map((paper) => ({
      paper,
      setName: 'A',
      setter: staffByCode(QP_SETTER_CODE[paper.branch]),
      refNo: `COE/QPS/${tag}/${paper.subject.code}`,
      letterDate: addDays(start, -56),
      expectedDate: addDays(start, -28),
      receivedDate: addDays(start, -31),
      maxMarks: 100,
      setCount: 2,
      schemeCount: 1,
      translation: false,
      usage: 'Used',
      remarks: '',
    }));
}

/**
 * The throw-away request of the add / edit / delete test: a second set (B) of the semester's first written paper, asked
 * of the other department's setter, with a Tamil translation, not received yet. Deleted again by the test.
 */
export function temporaryQpRequest(semester: number): QpRequestData {
  const [first] = qpRequestsOfSemester(semester) as [QpRequestData];
  const other: BranchCode = first.paper.branch === 'CSE' ? 'ECE' : 'CSE';
  return {
    ...first,
    setName: 'B',
    setter: staffByCode(QP_SETTER_CODE[other]),
    refNo: `COE/QPS/${cycleTag(cycleOfSemester(semester))}/TMP-B`,
    expectedDate: addDays(first.expectedDate, 7),
    receivedDate: '',
    setCount: 1,
    translation: true,
    usage: 'Not decided',
    remarks: 'Temporary request for the automated test',
  };
}

/** A paper whose subject was already set for an earlier exam, with that earlier request: an arrear, or a paper the next batch writes. */
export interface ReusablePaper {
  exam: number;
  paper: QpPaperData;
  earlierExam: number;
  earlier: QpRequestData;
}

/** The first one among the exams held so far. */
export function reusablePaper(lastExam: number): ReusablePaper | undefined {
  for (let exam = 2; exam <= lastExam; exam += 1) {
    for (const { paper } of qpRequestsOfSemester(exam)) {
      for (let earlierExam = exam - 1; earlierExam >= 1; earlierExam -= 1) {
        const earlier = qpRequestsOfSemester(earlierExam).find((r) => r.paper.subject.code === paper.subject.code);
        if (earlier) return { exam, paper, earlierExam, earlier };
      }
    }
  }
  return undefined;
}

/** The throw-away request made with "Use existing": the earlier setter's set again, as set B of the later exam's paper. */
export function reusedQpRequest({ exam, paper, earlierExam, earlier }: ReusablePaper): QpRequestData {
  const own = qpRequestsOfSemester(exam).find((r) => r.paper.qpCode === paper.qpCode) as QpRequestData;
  return {
    ...own,
    setName: 'B',
    setter: earlier.setter,
    refNo: `COE/QPS/${cycleTag(cycleOfSemester(exam))}/REUSE-B`,
    receivedDate: '',
    setCount: 1,
    usage: 'Not decided',
    remarks: `Reused from ${cycleOfSemester(earlierExam).name}, set ${earlier.setName}`,
  };
}

/** What the edit of the temporary request changes: it comes back and is kept in reserve. */
export const TEMPORARY_QP_RECEIPT = { usage: 'Not used' as QpUsageLabel, remarks: 'Kept in reserve' };

/** The request's details line on its card. */
export const qpRequestLine = (r: Pick<QpRequestData, 'letterDate' | 'expectedDate' | 'receivedDate' | 'setCount' | 'schemeCount' | 'translation'>): string =>
  `Requested ${shortDate(r.letterDate)} · expected ${r.expectedDate ? shortDate(r.expectedDate) : '—'} · received ${r.receivedDate ? shortDate(r.receivedDate) : '—'} · ` +
  `${r.setCount} set(s), ${r.schemeCount} scheme(s)${r.translation ? ' · translation' : ''}`;

/** A setter as the "Question paper setter" list names them, e.g. "Dr. A. Ramesh Kumar, Professor (Computer Science and Engineering) · QP UG". */
export function setterOptionLabel(s: StaffData): string {
  const ug = s.preferences.includes('Q.P. setting UG');
  const pg = s.preferences.includes('Q.P. setting PG');
  const qp = ug || pg ? ` · QP ${[ug && 'UG', pg && 'PG'].filter(Boolean).join('/')}` : '';
  return `${s.name}${s.category === 'External' ? ' [External]' : ''}, ${s.designation} (${s.department ?? s.board ?? ''})${qp}`;
}

/** Only staff with a Q.P. setting preference are offered as setters. */
export const isQpSetter = (s: StaffData): boolean => s.status === 'Active' && s.preferences.some((p) => p.startsWith('Q.P. setting'));

/** A branch's name, as the Programme / branch filters offer it. */
export const branchNameOf = (branch: BranchCode): string => BATCH2022.branches.find((b) => b.code === BRANCH_CODE[branch])?.name ?? branch;

/** The app's refusals, word for word (packages/shared/src/qp-setting.ts and the server's qp-setting.service.ts). */
export const QP_REFUSALS = {
  noSetter: 'Choose the question paper setter',
  noSet: 'Enter the set, for example A',
  noRequestDate: 'Choose the date of the request',
  expectedBeforeRequest: 'The expected date cannot be before the request date',
  receivedBeforeRequest: 'The paper cannot be received before it was requested',
  usageBeforeReceipt: 'A paper can be marked used or not used only after it is received',
  noSets: 'At least one set',
  noMarks: 'Maximum marks must be at least 1',
  duplicateSet: 'This set of the paper already has a request. Choose another set name or edit that request.',
  duplicateRef: 'That reference number is already used in this cycle.',
} as const;
