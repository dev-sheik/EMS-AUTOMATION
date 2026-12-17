import { test } from '../../fixtures/auth.fixture';
import type { Page } from '@playwright/test';
import { BATCH_YEAR } from '../../config';
import { SEMESTERS } from '../../test-data';
import { ensureExamHalls } from '../../utils/ensure/ensureExamHalls';
import { ensureExamSettings } from '../../utils/ensure/ensureExamSettings';
import { ensureFinalClassification } from '../../utils/ensure/ensureFinalClassification';
import { ensureHolidays } from '../../utils/ensure/ensureHolidays';
import { ensureInstitutionSettings } from '../../utils/ensure/ensureInstitutionSettings';
import { ensureInternalTestSettings } from '../../utils/ensure/ensureInternalTestSettings';
import { ensureNonLetterGrades } from '../../utils/ensure/ensureNonLetterGrades';
import { ensureProgrammes } from '../../utils/ensure/ensureProgrammes';
import { ensureSemesterGrades } from '../../utils/ensure/ensureSemesterGrades';
import { ensureStaff } from '../../utils/ensure/ensureStaff';
import { ensureStudents } from '../../utils/ensure/ensureStudents';
import { ensureSubjects } from '../../utils/ensure/ensureSubjects';
import { ensureUserPrivileges } from '../../utils/ensure/ensureUserPrivileges';
import { AUTOMATED_THROUGH_SEMESTER, semesterSteps } from '../../utils/flow/conductSemester';

/**
 * Batch 2022's whole life in the app, like a real college: the setup a college does before the batch's first exam,
 * then each of the 8 semesters conducted in turn (see utils/flow/conductSemester.ts). Every step ensures its data:
 * created when missing, otherwise verified, so the flow can be run again on the same database.
 *
 * Transfer and Rejoin Handling is not part of the setup: its moves are events of semester 7 and are recorded there.
 */
const SETUP: readonly { name: string; run: (page: Page) => Promise<unknown> }[] = [
  { name: 'Programmes & Branches', run: ensureProgrammes },
  { name: 'Subjects (the 8-semester curriculum)', run: ensureSubjects },
  { name: 'Students, with register numbers', run: ensureStudents },
  { name: 'Non-Letter Grade Classes', run: ensureNonLetterGrades },
  { name: 'Semester Grade Scheme', run: ensureSemesterGrades },
  { name: 'Final Classification Scheme', run: ensureFinalClassification },
  { name: 'Staff', run: ensureStaff },
  { name: 'Exam Halls', run: ensureExamHalls },
  { name: 'Holidays', run: ensureHolidays },
  { name: 'Institution Settings', run: ensureInstitutionSettings },
  { name: 'Exam Settings, with the 8 semester exam cycles', run: ensureExamSettings },
  { name: 'Internal Test Settings', run: ensureInternalTestSettings },
  { name: 'User Privileges', run: ensureUserPrivileges },
];

test.describe(`Full flow: batch ${BATCH_YEAR} from setup to graduation`, () => {
  test.describe.configure({ mode: 'serial' });

  for (const step of SETUP) {
    test(`setup: ${step.name}`, async ({ sharedPage }, testInfo) => {
      const result = await step.run(sharedPage);
      testInfo.annotations.push({ type: 'ensure', description: `${step.name}: ${JSON.stringify(result)}` });
    });
  }

  for (let n = 1; n <= SEMESTERS; n++) {
    test(`semester ${n}: ${semesterSteps(n).map((s) => s.name).join('; ')}`, async ({ sharedPage }, testInfo) => {
      // The flow stops at the last semester whose exam process is automated, so the batch never moves on past a
      // semester it has not sat.
      test.fixme(n > AUTOMATED_THROUGH_SEMESTER, `semester ${n}'s exam process is not automated yet (automated through semester ${AUTOMATED_THROUGH_SEMESTER})`);
      for (const step of semesterSteps(n)) {
        await test.step(step.name, async () => {
          const result = await step.run(sharedPage);
          testInfo.annotations.push({ type: 'ensure', description: `semester ${n}, ${step.name}: ${JSON.stringify(result ?? 'done')}` });
        });
      }
    });
  }
});
