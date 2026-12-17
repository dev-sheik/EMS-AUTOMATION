import { Page } from '@playwright/test';
import { ExaminerAppointmentsPage } from '../../pages/exam-preparation/ExaminerAppointmentsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { StaffPage } from '../../pages/setup/StaffPage';
import { ensureNominalRoll } from './ensureNominalRoll';
import { once } from './once';

/**
 * What the appointments need: the subjects registered on the semester's nominal roll (the screen lists those; the
 * timetable is not needed, the valuation dates come from the data set) and the examiners (Setup > Staff). The roll
 * chain already ensures the subjects, so the staff are checked on their own screen rather than through ensureStaff.
 */
export async function ensureExaminerAppointmentsPrerequisites(page: Page, semesterNo: number): Promise<void> {
  await ensureNominalRoll(page, semesterNo);
  await new StaffPage(page).ensureAll();
}

/** Every subject of a semester's exam with its examiner appointed. */
export async function ensureExaminerAppointments(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureExaminerAppointments:${semesterNo}`, async () => {
    await ensureExaminerAppointmentsPrerequisites(page, semesterNo);
    return new ExaminerAppointmentsPage(page).ensureSemester(semesterNo);
  });
}
