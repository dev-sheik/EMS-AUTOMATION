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
import { rememberEnsures } from '../../utils/ensure/once';
import { AUTOMATED_THROUGH_SEMESTER, type SemesterStep, graduationSteps, semesterSteps, supplementarySteps } from '../../utils/flow/conductSemester';

// In this flow a step's prerequisites were verified by the steps before it, so each ensure runs once per run (see
// utils/ensure/once.ts). Set at load, so a worker restarted after a failure has it on too.
rememberEnsures();

/**
 * A semester is one test holding its whole exam process (roll, forms, papers, timetable, seating, attendance, marks,
 * moderation, results), done slowly like a person, so it gets far more than the 4 minutes of an ordinary test.
 */
const SEMESTER_TIMEOUT = 3 * 60 * 60 * 1000;
/** A setup step creates a whole module's data on a fresh database (e.g. ~100 subjects), more than 4 minutes. */
const SETUP_TIMEOUT = 30 * 60 * 1000;

/**
 * Batch 2022's whole life in the app, like a real college: the setup a college does before the batch's first exam,
 * then each of the 8 semesters conducted in turn (see utils/flow/conductSemester.ts), the supplementary exam for the
 * paper still pending after semester 8, and graduation: every student's consolidated grade sheet and classification. Every step ensures its data:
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
      test.setTimeout(SETUP_TIMEOUT);
      const result = await step.run(sharedPage);
      testInfo.annotations.push({ type: 'ensure', description: `${step.name}: ${JSON.stringify(result)}` });
    });
  }

  for (let n = 1; n <= SEMESTERS; n++) {
    test(`semester ${n}: ${semesterSteps(n).map((s) => s.name).join('; ')}`, async ({ sharedPage }) => {
      // The flow stops at the last semester whose exam process is automated, so the batch never moves on past a
      // semester it has not sat.
      test.fixme(n > AUTOMATED_THROUGH_SEMESTER, `semester ${n}'s exam process is not automated yet (automated through semester ${AUTOMATED_THROUGH_SEMESTER})`);
      test.setTimeout(SEMESTER_TIMEOUT);
      await runSteps(`semester ${n}`, semesterSteps(n), sharedPage);
    });
  }

  // After the last semester: the supplementary exam, then graduation. Both wait for semester 8 to be conducted.
  const lifeEnd: readonly { name: string; steps: SemesterStep[] }[] = [
    { name: 'supplementary exam', steps: supplementarySteps() },
    { name: 'graduation', steps: graduationSteps() },
  ];
  for (const stage of lifeEnd) {
    test(`${stage.name}: ${stage.steps.map((s) => s.name).join('; ')}`, async ({ sharedPage }) => {
      test.fixme(AUTOMATED_THROUGH_SEMESTER < SEMESTERS, `the ${stage.name} follows semester ${SEMESTERS}, which is not automated yet`);
      test.setTimeout(SEMESTER_TIMEOUT);
      await runSteps(stage.name, stage.steps, sharedPage);
    });
  }
});

/** Runs a stage's steps in order, each as a report step, and records what each ensured. */
async function runSteps(stage: string, steps: readonly SemesterStep[], page: Page): Promise<void> {
  for (const step of steps) {
    await test.step(step.name, async () => {
      const result = await step.run(page);
      test.info().annotations.push({ type: 'ensure', description: `${stage}, ${step.name}: ${JSON.stringify(result ?? 'done')}` });
    });
  }
}
