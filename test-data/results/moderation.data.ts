import { BATCH_YEAR } from '../../config';
import { batchSemester } from '../setup/batches.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { MarkLine, branchNameOf, markLinesOfCycle, outcomeOf } from './mark-entry.data';

/**
 * Moderation (RS-01): marks added to the end semester mark of a student who fails exactly ONE subject of the semester
 * by no more than the allowed marks (apps/server/src/moderation). Run only shows who is eligible (nothing is saved);
 * Update applies the ticked rows as one run; Reverse takes the latest run back.
 *
 * The marks needed ("REQ.") are the larger of what the end semester minimum and the total minimum still need. Only the
 * subjects of the chosen semester count, so an arrear (a subject of an earlier semester) is never moderated.
 *
 * The marks plan's failures must stay failures, so no batch's moderation is ever applied: each semester is Run
 * with the default allowance and the eligibility list is checked, nothing more. Two planned failures WOULD be eligible
 * under the default allowance of 5 (Arun Prasad's laboratory CS3006 in semester 3, 15 of 40, and Divya Lakshmi's CS7002
 * in semester 7, 25 of 60, each 5 short), so Update must never be pressed for them: the examination board declined.
 */

/** The screen's defaults: 5 marks per semester, no per-subject limit. */
export const DEFAULT_ALLOWANCE = 5;
/** The most the allowance boxes take. */
export const MAX_ALLOWANCE = 50;

export interface ModerationLine {
  line: MarkLine;
  branchName: string;
  /** The moderation marks needed to pass. */
  required: number;
}

export interface AnalysisLine {
  label: string;
  registered: number;
  passedBefore: number;
  passPercentBefore: number;
  passedAfter: number;
  totalAfter: number;
  passPercentAfter: number;
}

export interface ModerationExpectation {
  rows: ModerationLine[];
  summary: AnalysisLine;
  course: AnalysisLine[];
  subject: AnalysisLine[];
}

/** Pass percentage to one decimal place, as the app rounds it. */
export const percent = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10);

const analysis = (label: string, registered: number, before: number, after: number): AnalysisLine => ({
  label,
  registered,
  passedBefore: before,
  passPercentBefore: percent(before, registered),
  passedAfter: after,
  totalAfter: before + after,
  passPercentAfter: percent(before + after, registered),
});

/** requiredModeration in @ems/shared: null when moderation cannot help (absent). */
function required(l: MarkLine): number | null {
  if (l.val === 'AB') return null;
  return Math.max(0, l.subject.externalMin - l.val, l.subject.totalMin - (l.cia + l.val));
}

/**
 * What Run shows for a batch's own semester in an exam (for batch 2022 the exam number is the semester) under the given
 * allowance, worked out from the marks plan the same way the server does.
 */
export function expectedModeration(exam: number, maxPerSemester = DEFAULT_ALLOWANCE, maxPerSubject: number | null = null, batch: number = BATCH_YEAR): ModerationExpectation {
  // Only the subjects of the semester count: arrears of earlier semesters are left out.
  const lines = markLinesOfCycle(exam, batch).filter((l) => l.subject.semester === batchSemester(batch, exam));
  const byStudent = new Map<string, MarkLine[]>();
  for (const l of lines) byStudent.set(l.student.admissionNo, [...(byStudent.get(l.student.admissionNo) ?? []), l]);

  const rows: ModerationLine[] = [];
  const course = new Map<string, { registered: number; before: number; after: number }>();
  const subject = new Map<string, { registered: number; before: number; after: number }>();
  const bump = (map: typeof course, key: string) => map.get(key) ?? map.set(key, { registered: 0, before: 0, after: 0 }).get(key)!;
  let registered = 0;
  let passed = 0;
  let beneficiaries = 0;

  for (const mine of byStudent.values()) {
    const failed = mine.filter((l) => l.result === 'RA');
    const notPassed = mine.filter((l) => l.result !== 'PASS');
    let eligible: ModerationLine | null = null;
    if (failed.length === 1 && notPassed.length === 1) {
      const f = failed[0] as MarkLine;
      const need = required(f);
      const within = need !== null && need > 0 && need <= maxPerSemester && (maxPerSubject === null || need <= maxPerSubject);
      if (within) eligible = { line: f, branchName: branchNameOf(f.branch), required: need };
    }
    const allPass = notPassed.length === 0;
    registered++;
    if (allPass) passed++;
    if (eligible) {
      beneficiaries++;
      rows.push(eligible);
    }
    const c = bump(course, branchNameOf((mine[0] as MarkLine).branch));
    c.registered++;
    if (allPass) c.before++;
    if (eligible) c.after++;
    for (const l of mine) {
      const s = bump(subject, l.subject.code);
      s.registered++;
      if (l.result === 'PASS') s.before++;
      if (eligible && eligible.line === l) s.after++;
    }
  }
  rows.sort((a, b) => a.branchName.localeCompare(b.branchName) || a.line.registerNo.localeCompare(b.line.registerNo, undefined, { numeric: true }) || a.line.subject.code.localeCompare(b.line.subject.code));
  const lines2 = (map: typeof course) => [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => analysis(k, v.registered, v.before, v.after));
  return { rows, summary: analysis('Total', registered, passed, beneficiaries), course: lines2(course), subject: lines2(subject) };
}

/**
 * The smallest allowance that makes a semester's planned failure eligible, for the test that shows how a larger
 * allowance would turn it into a pass (Run only, or Update followed by Reverse). Undefined when no failure of the
 * semester can be moderated at all (an absence, or more than one failure).
 */
export function allowanceToModerate(semesterNo: number): { allowance: number; row: ModerationLine } | undefined {
  for (let allowance = 1; allowance <= MAX_ALLOWANCE; allowance++) {
    const row = expectedModeration(semesterNo, allowance).rows[0];
    if (row) return { allowance, row };
  }
  return undefined;
}

/** A failed paper after `marks` moderation marks: what Mark Entry and Individual Mark Entry then show. */
export const moderatedOutcome = (row: ModerationLine, marks: number) => outcomeOf(row.line.subject, row.line.cia, row.line.val, marks);

/** The degree (programme level) the screen offers. */
export const DEGREE = BATCH2022.level.name;

export const BRANCH_ORDER: readonly BranchCode[] = ['CSE', 'ECE'];

/** The app's wording on the Moderation screen. */
export const MODERATION_TEXT = {
  noneEligible: 'No student is eligible: eligible means exactly one failed subject in the semester, needing no more than the allowed marks.',
  runAgain: 'Change the choices above and choose Run to see who is eligible.',
  updated: 'Moderation marks were added to the selected rows.',
  reversed: 'The latest moderation was reversed.',
  reverseConfirm: 'Reverse the latest moderation for this batch, degree and semester?',
  alreadyApplied: 'Already applied: reverse it first',
  published: 'The results of this exam cycle are published, so moderation cannot be changed.',
} as const;
