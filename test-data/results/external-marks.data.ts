import { byNumber, remember } from '../remember';
import { dummyNumberOf } from '../exam-preparation/dummy-numbering.data';
import { appointmentsOfSemester } from '../exam-preparation/examiner-appointments.data';
import { supplementaryTimetable } from '../exam-preparation/exam-timetable.data';
import { batchesInExam } from '../setup/batches.data';
import { BranchCode } from '../setup/programmes-branches.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SubjectData } from '../setup/subjects.data';
import { MarkLine, markLinesOf } from './mark-entry.data';
import { AttemptCycle } from './marks-plan.data';

export { VALUATION_MAX, toEse, valuationMarkOf, valuedOutOf } from './mark-entry.data';

/**
 * End-semester (external) mark entry, as on the valuation camp's screens (app main 5d09268):
 *  - Theory Mark Entry (RS-05): the written papers, by dummy number, question by question against the paper's
 *    Question Paper Template. Our papers are valued out of 100 (the app's default for an ESE maximum below 100), so the
 *    app's standard template applies without anyone saving one: Part A, 10 compulsory questions of 2 marks; Part B, 5
 *    either / or questions of 16 marks (A or B). The total of a script is the VAL mark, converted to the ESE maximum.
 *  - Practical Mark Entry (RS-06): the laboratories and project work, by register number, one total per student
 *    (also valued out of 100 and converted).
 * Each sheet is saved and uploaded in one go: uploading writes the end-semester marks and locks the sheet.
 * Final Mark Review (RS-04) then shows the consolidated sheet; its Update finalizes the results.
 */

/** One question part of the standard template: the label the sheet shows ("7", "11-A (i)") and its maximum. */
export interface TemplateItem {
  label: string;
  max: number;
}

/** The standard template in paper order: 1–10 (2 marks), then 11-A … 15-A and their B choices (16 marks). */
export const STANDARD_TEMPLATE: readonly TemplateItem[] = [
  ...Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), max: 2 })),
  ...Array.from({ length: 5 }, (_, i) => [
    { label: `${i + 11}-A (i)`, max: 16 },
    { label: `${i + 11}-B (i)`, max: 16 },
  ]).flat(),
];

/**
 * How a script's VAL mark is split over the questions, as an examiner would award it: Part A first (2 marks a
 * question), then the A choice of each Part B question (up to 16 each). Questions given nothing are left empty.
 */
export function scriptMarks(val: number): { label: string; mark: number }[] {
  const out: { label: string; mark: number }[] = [];
  let left = val;
  for (const item of STANDARD_TEMPLATE.filter((t) => !t.label.includes('-B'))) {
    if (left <= 0) break;
    const mark = Math.min(item.max, left);
    out.push({ label: item.label, mark });
    left -= mark;
  }
  return out;
}

/** The session ticks of the mark entry screens. Valuations here are done in the first half of the forenoon. */
export type ValuationSession = 'F1' | 'F2' | 'A1' | 'A2' | 'FD';
export const VALUATION_SESSION: ValuationSession = 'F1';

/** One answer script (theory) or one student (practical) of a sheet. */
export interface EntryLine {
  line: MarkLine;
  /** The dummy number of a theory script; null for a practical (entered by register number) or an absentee. */
  dummyNo: number | null;
  /** The VAL mark out of 100, or AB. */
  valMark: number | 'AB';
}

/** A theory sheet: one Q.P. code, its dummy numbers from–to (up to 30 scripts), and who valued it when. */
export interface TheorySheet {
  qpCode: string;
  subject: SubjectData;
  from: number;
  to: number;
  scripts: EntryLine[];
  examiner: StaffData;
  chief: StaffData;
  enteredBy: StaffData;
  valuationDate: string;
}

/** A practical sheet: one course of one batch's branch, every student registered for it. */
export interface PracticalSheet {
  branch: BranchCode;
  batch: number;
  subject: SubjectData;
  students: EntryLine[];
  internalExaminer: StaffData;
  externalExaminer: StaffData;
  enteredBy: StaffData;
  valuationDate: string;
}

/** The most scripts one theory sheet takes (SCRIPTS_PER_SHEET). */
export const SCRIPTS_PER_SHEET = 30;

const entryOf = (l: MarkLine, semester: AttemptCycle): EntryLine => ({
  line: l,
  dummyNo: l.subject.category === 'Theory' ? dummyNumberOf(l.student.admissionNo, l.subject.code, semester) : null,
  valMark: l.valMark,
});

/**
 * Who values a subject and when: the examiner and day its appointment gives (theory three working days after the exam).
 * The supplementary exam has no appointments of its own (they were made for the paper's first exam), so its scripts
 * go to the examiner of the paper's own semester and are valued three days after the supplementary exam.
 */
function valuationOf(semester: AttemptCycle, subject: SubjectData): { examiner: StaffData; date: string } {
  if (semester === 'SUPPLEMENTARY') {
    const entry = supplementaryTimetable().find((e) => e.subject.code === subject.code);
    if (!entry) throw new Error(`${subject.code} is not on the supplementary timetable`);
    const date = new Date(`${entry.examDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 3);
    return { examiner: valuationOf(subject.semester, subject).examiner, date: date.toISOString().slice(0, 10) };
  }
  const appointment = appointmentsOfSemester(semester).find((a) => a.subject.code === subject.code);
  if (!appointment) throw new Error(`${subject.code} has no examiner appointment in semester ${semester}`);
  return { examiner: appointment.examiner, date: (appointment.dates[0] as { date: string }).date };
}

/** The chief examiner of a theory valuation: the head of the department's valuation, never the examiner. */
const chiefFor = (examiner: StaffData): StaffData => staffByCode(examiner.code === 'STF003' ? 'STF001' : 'STF003');

/** Who keys the marks in at the camp. */
export const DATA_ENTRY_STAFF = 'STF002';

/**
 * The theory sheets of an exam's cycle: the scripts of each written Q.P. code in dummy-number order, in bundles of 30 (a
 * sheet takes no more), so a paper of 100 students has four sheets. Seniors and juniors who write the same paper are
 * numbered, and therefore bundled, together.
 */
export const theorySheets = (semester: AttemptCycle): TheorySheet[] => remember(theorySheetsOf, String(semester), () => makeTheorySheets(semester));
const theorySheetsOf = new Map<string, TheorySheet[]>();

function makeTheorySheets(semester: AttemptCycle): TheorySheet[] {
  const lines = (['CSE', 'ECE'] as const).flatMap((b) => batchesInExam(semester).flatMap((batch) => markLinesOf(b, semester, batch))).filter((l) => l.subject.category === 'Theory');
  const byQp = new Map<string, EntryLine[]>();
  for (const l of lines) byQp.set(l.qpCode, [...(byQp.get(l.qpCode) ?? []), entryOf(l, semester)]);
  return [...byQp.entries()].flatMap(([qpCode, all]) => {
    const written = all.filter((e) => e.dummyNo !== null).sort((a, b) => (a.dummyNo as number) - (b.dummyNo as number));
    const subject = (all[0] as EntryLine).line.subject;
    const { examiner, date } = valuationOf(semester, subject);
    const bundles = Array.from({ length: Math.ceil(written.length / SCRIPTS_PER_SHEET) }, (_, i) => written.slice(i * SCRIPTS_PER_SHEET, (i + 1) * SCRIPTS_PER_SHEET));
    return bundles.map((scripts) => ({
      qpCode,
      subject,
      from: (scripts[0] as EntryLine).dummyNo as number,
      to: (scripts[scripts.length - 1] as EntryLine).dummyNo as number,
      scripts,
      examiner,
      chief: chiefFor(examiner),
      enteredBy: staffByCode(DATA_ENTRY_STAFF),
      valuationDate: date,
    }));
  });
}

/** The practical sheets of an exam's cycle: one per laboratory or project of each batch's branch, students in register order. */
export const practicalSheets = (semester: AttemptCycle): PracticalSheet[] => remember(practicalSheetsOf, String(semester), () => makePracticalSheets(semester));
const practicalSheetsOf = new Map<string, PracticalSheet[]>();

function makePracticalSheets(semester: AttemptCycle): PracticalSheet[] {
  const out: PracticalSheet[] = [];
  for (const { branch, batch } of (['CSE', 'ECE'] as const).flatMap((b) => batchesInExam(semester).map((year) => ({ branch: b, batch: year })))) {
    const lines = markLinesOf(branch, semester, batch).filter((l) => l.subject.category !== 'Theory');
    const codes = [...new Set(lines.map((l) => l.subject.code))];
    for (const code of codes) {
      const students = lines
        .filter((l) => l.subject.code === code)
        .sort((a, b) => byNumber(a.registerNo, b.registerNo))
        .map((l) => entryOf(l, semester));
      const subject = (students[0] as EntryLine).line.subject;
      const { examiner, date } = valuationOf(semester, subject);
      // The appointed examiner is the internal one; the college's external examiner comes from outside (EXT001),
      // except for project work, whose appointed examiner is already the external one.
      const external = staffByCode('EXT001');
      const internal = examiner.code === external.code ? staffByCode(branch === 'CSE' ? 'STF002' : 'STF004') : examiner;
      out.push({ branch, batch, subject, students, internalExaminer: internal, externalExaminer: external, enteredBy: staffByCode(DATA_ENTRY_STAFF), valuationDate: date });
    }
  }
  return out;
}

/** The app's wording on the entry screens. */
export const EXTERNAL_MARKS_TEXT = {
  theoryUploaded: 'The marks are uploaded and locked.',
  practicalUploaded: 'The marks are uploaded and locked.',
  theoryUploadWarning: 'Marks once uploaded cannot be changed. Please check the marks and dummy numbers before uploading.',
  locked: 'LOCKED.',
  /** Theory: "The results of this exam cycle are published, so its marks can no longer be entered or changed." */
  published: 'The results of this exam cycle are published',
  /** Practical: "The results of this cycle are published, so these marks can no longer be changed." */
  practicalPublished: 'The results of this cycle are published',
} as const;

/* ---------- the module specs (tests/results/01-theory-mark-entry, 02-practical-mark-entry) ---------- */

/**
 * The reason typed when the specs unlock the supplementary exam's uploaded theory sheet to try the refusals (rule
 * RS-05-R9: an unlock needs a written reason). The same marks are uploaded again afterwards, so only the audit trail
 * records the visit.
 */
export const UNLOCK_REASON = 'Automation check of the mark entry refusals; the same marks are uploaded again';

/** The shortest reason the app accepts is 5 characters: one less keeps "Unlock marks" disabled. */
export const TOO_SHORT_REASON = 'Chk.';

/** The app's wording on Theory / Practical Mark Entry for the refusals the specs try. */
export const MARK_ENTRY_REFUSALS = {
  /** A question mark above its maximum (RS-05-R6): "<question>: <mark> is more than its <max> marks". */
  overQuestionMax: (question: string, mark: number, max: number) => `${question}: ${mark} is more than its ${max} marks`,
  /** The banner above the sheet while any script is wrong: nothing can be saved. */
  needsCorrecting: (scripts: number) => `${scripts} script${scripts === 1 ? '' : 's'} need correcting before the marks can be saved.`,
  /** An either/or question: the other choice's cell is closed while one choice has a mark (RS-05-R6). */
  closedChoice: (dummyNo: number, question: string, markedChoice: string) => `Dummy number ${dummyNo}, question ${question} (closed: ${markedChoice} has a mark)`,
  sameExaminer: 'The examiner and the chief examiner must be different people.',
  futureDate: 'The date of valuation is in the future.',
  unlockReasonLabel: 'Reason for unlocking (at least 5 characters)',
  unlocked: 'Unlocked. Correct the marks, then upload them again.',
  theoryPublishedFull: 'The results of this exam cycle are published, so its marks can no longer be entered or changed.',
  practicalPublishedFull: 'The results of this cycle are published, so these marks can no longer be changed.',
} as const;

/** Practical Mark Entry's wording while a sheet is open for marks (tried on a throwaway database, on an unlocked sheet). */
export const PRACTICAL_OPEN_TEXT = {
  noUnlockRight: 'Only someone with the unlock permission can open it for changes.',
  shortReason: 'Give the reason for unlocking (at least 5 characters)',
  unlocked: 'The sheet is unlocked. Make the changes, then upload the marks again.',
  draftSaved: 'The marks are saved as a draft. Upload them when every student is entered.',
  notAMark: (registerNo: string, typed: string) => `${registerNo}: "${typed}" is not a mark. Enter a number, AB or WH.`,
  aboveMax: (registerNo: string, mark: number, max: number) => `${registerNo}: ${mark} is more than the maximum mark ${max}`,
  notEntered: (registerNos: readonly string[]) => `Enter every student before uploading (AB for absent). Not entered: ${registerNos.join(', ')}.`,
  sameExaminers: 'The internal and external examiners must be different people.',
  noDate: 'Enter the date of valuation.',
  futureDate: 'The date of valuation is in the future.',
  /** Record and practical marks entered apart: the two maxima must make up the course's maximum, and both marks are needed. */
  maximaDoNotAddUp: (max: number, sum: number) => `The record maximum and the practical maximum must add up to the Max. Mark ${max} (they add up to ${sum}).`,
  bothMarks: (registerNo: string) => `${registerNo}: enter both the record mark and the practical mark`,
  aboveRecordMax: (registerNo: string, mark: number, max: number) => `${registerNo}: the record mark ${mark} is more than ${max}`,
  aboveTotalMax: (registerNo: string, total: number, max: number) => `${registerNo}: the total ${total} is more than the maximum mark ${max}`,
} as const;

/** How a laboratory's 100 marks are split when the record and the practical are marked apart (RS-06-R2). */
export const RECORD_SPLIT = { record: 20, practical: 80 } as const;

/** The day after today (yyyy-mm-dd), for the "valuation date in the future" refusal. */
export function tomorrow(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString('en-CA');
}

/* ---------- the printed mark statements ---------- */

const DIGITS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

/** A mark in words, digit by digit: 69 is "SIX NINE". An absentee is "ABSENT". */
export const markInWords = (mark: number | 'AB'): string => (mark === 'AB' ? 'ABSENT' : [...String(mark)].map((d) => DIGITS[Number(d)]).join(' '));

/** A line of the practical mark statement's abstract: 91-100, 81-90, 71-80, 61-70, 56-60, 50-55, below 50, absent, total. */
export function abstractOfMarks(marks: readonly (number | 'AB')[]): string[] {
  const between = (over: number, upTo: number) => marks.filter((m) => m !== 'AB' && m > over && m <= upTo).length;
  const counts = [between(90, 100), between(80, 90), between(70, 80), between(60, 70), between(55, 60), between(49, 55), between(-1, 49), marks.filter((m) => m === 'AB').length];
  return [...counts.map((n) => (n === 0 ? '-' : String(n))), String(marks.length)];
}
