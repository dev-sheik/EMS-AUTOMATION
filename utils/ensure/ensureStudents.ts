import { Page } from '@playwright/test';
import { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { InstitutionSettingsPage } from '../../pages/setup/InstitutionSettingsPage';
import { StudentsPage } from '../../pages/setup/StudentsPage';
import { BATCH_YEAR } from '../../config';
import { examOfSemester } from '../../test-data';
import { expectNotTooLate } from '../flow/resultsPublished';
import { ensureProgrammes } from './ensureProgrammes';
import { once } from './once';

/**
 * The students a batch (2022 unless another is given) admits to its first year, both branches, with register numbers.
 * Needs the branches (Programmes & Branches) and the institution code (Institution Settings), so those are ensured
 * first. Students who join a class later (lateral entry) or change batch are events of a later year: see ensureClasses.
 */
export async function ensureStudents(page: Page, batch: number = BATCH_YEAR): Promise<Record<string, EnsureResult>> {
  return once(`ensureStudents:${batch}`, async () => {
    await ensureProgrammes(page, batch);
    await new InstitutionSettingsPage(page).ensureInstitutionCode();
    const tooLate = () => expectNotTooLate(page, examOfSemester(batch, 1), `the full class of batch ${batch} (EMS_CLASS_SIZE=0 keeps a database that has only the named students)`);
    return new StudentsPage(page).ensureAll(batch, tooLate);
  });
}
