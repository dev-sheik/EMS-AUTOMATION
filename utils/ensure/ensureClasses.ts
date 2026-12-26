import { Page } from '@playwright/test';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { StudentsPage } from '../../pages/setup/StudentsPage';
import { TransferRejoinHandlingPage } from '../../pages/setup/TransferRejoinHandlingPage';
import { BREAKS, BreakData, LATERAL_STUDENTS, batchesInExam, breakExam, examOfSemester, rejoinExam } from '../../test-data';
import { expectNotTooLate } from '../flow/resultsPublished';
import { ensureProgrammes } from './ensureProgrammes';
import { ensureStudents } from './ensureStudents';
import { ensureSubjects } from './ensureSubjects';
import { once } from './once';

/**
 * The classes of a college with several batches, year by year: a new batch is admitted, a lateral entry student joins the
 * second year, a student takes a break or comes back. Each is a real-time event: done when the college moves on to the
 * exam it comes before, never earlier, or the app would leave the student off (or put them on) the rolls before it. Nor
 * later: once that exam's results are out, a missing one is refused instead of made (expectNotTooLate).
 */

/** A new batch before its first exam: its programmes, its curriculum, and its students with register numbers. */
export async function ensureBatch(page: Page, batch: number): Promise<Record<string, EnsureResult>> {
  return { ...(await ensureProgrammes(page, batch)), ...(await ensureSubjects(page, batch)), ...(await ensureStudents(page, batch)) };
}

/** The first exam a lateral entry student writes. */
export const lateralExam = (s: (typeof LATERAL_STUDENTS)[number]): number => examOfSemester(s.batch, s.lateralFrom as number);

/** The batches a lateral entry student joins when the college moves on to an exam. */
export const lateralEntryAt = (exam: number): number[] => [...new Set(LATERAL_STUDENTS.filter((s) => lateralExam(s) === exam).map((s) => s.batch))];

/** The lateral entry students of a batch, with their register numbers. Needs the batch's own students first. */
export async function ensureLateralEntry(page: Page, batch: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureLateralEntry:${batch}`, async () => {
    await ensureStudents(page, batch);
    const students = new StudentsPage(page);
    for (const s of LATERAL_STUDENTS.filter((x) => x.batch === batch)) {
      if (!(await students.has(s))) await expectNotTooLate(page, lateralExam(s), `${s.name}'s lateral entry`);
    }
    return students.ensureLateralEntry(batch);
  });
}

/** A student's break, recorded as their status. */
export async function ensureBreak(page: Page, b: BreakData): Promise<Record<string, EnsureResult>> {
  return once(`ensureBreak:${b.student.admissionNo}`, async () => {
    await ensureStudents(page, b.student.batch);
    const moves = new TransferRejoinHandlingPage(page);
    if ((await moves.breakState(b)) === 'studying') await expectNotTooLate(page, breakExam(b), `${b.student.name}'s break`);
    return { [`${b.student.admissionNo} on a break from semester ${b.breakFrom}`]: await moves.ensureBreak(b) };
  });
}

/** The student's rejoin with the junior batch, which must be there, after the break. */
export async function ensureRejoin(page: Page, b: BreakData): Promise<Record<string, EnsureResult>> {
  return once(`ensureRejoin:${b.student.admissionNo}`, async () => {
    await ensureStudents(page, b.toBatch);
    await ensureBreak(page, b);
    const moves = new TransferRejoinHandlingPage(page);
    if ((await moves.breakState(b)) !== 'rejoined') await expectNotTooLate(page, rejoinExam(b), `${b.student.name}'s rejoin`);
    return { [`${b.student.admissionNo} rejoined batch ${b.toBatch} in semester ${b.rejoinSemester}`]: await moves.ensureRejoin(b) };
  });
}

/**
 * The classes as they must be when an exam comes up: every batch that writes it, and every joining, break and rejoin up
 * to it. Call it only once the exam's cycle (or a later one) is current.
 */
export async function ensureClasses(page: Page, exam: number): Promise<Record<string, EnsureResult>> {
  const result: Record<string, EnsureResult> = {};
  for (const batch of batchesInExam(exam)) Object.assign(result, await ensureBatch(page, batch));
  for (let e = 1; e <= exam; e += 1) {
    for (const batch of lateralEntryAt(e)) Object.assign(result, await ensureLateralEntry(page, batch));
    for (const b of BREAKS) {
      if (breakExam(b) === e) Object.assign(result, await ensureBreak(page, b));
      if (rejoinExam(b) === e) Object.assign(result, await ensureRejoin(page, b));
    }
  }
  return result;
}
