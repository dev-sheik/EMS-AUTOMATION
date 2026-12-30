import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { cycleOfSemester, expectedApplications, expectedFeeWarnings, isSampled } from '../../test-data';
import { ensureNominalRoll } from '../../utils/ensure/ensureNominalRoll';
import { currentBatchSemester } from '../../utils/flow/batchSemester';

/**
 * Exam Application Forms for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022). The app works every form out of the
 * saved nominal roll and the fees: each student applies for the regular papers of semester 1 as a first appearance.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const cse = expectedApplications('CSE', SEMESTER);
const ece = expectedApplications('ECE', SEMESTER);

test.describe(`Exam Application Forms (EP-03), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Applications are made when the semester's exam comes up, from its saved roll.
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    await ensureNominalRoll(sharedPage, SEMESTER);
  });

  for (const [branch, expected] of [['CSE', cse], ['ECE', ece]] as const) {
    test(`there is one form for every ${branch} student on the saved roll, with their papers and fee`, async ({ examApplicationsPage: forms }) => {
      await forms.openForms(SEMESTER, branch);
      await forms.expectList(expected);
    });
  }

  test('a CSE student\'s form shows their particulars, the semester 1 courses as first appearances, and the fees', async ({ examApplicationsPage: forms }) => {
    await forms.openForms(SEMESTER, 'CSE');
    // Everyone with a story of their own, and samples of a full class (the list above covers the whole class).
    for (const e of cse.filter((x) => isSampled(x.line.student))) {
      await forms.selectStudent(e.line.student.name);
      await forms.expectForm(e, cycle);
    }
  });

  test('an ECE student\'s form lists the ECE papers', async ({ examApplicationsPage: forms }) => {
    const [first] = ece as [(typeof ece)[number]];
    await forms.openForms(SEMESTER, 'ECE');
    await forms.selectStudent(first.line.student.name);
    await forms.expectForm(first, cycle);
  });

  test('the form charges the roll\'s fee plus the semester grade sheet fee, and no fee is left unset', async ({ examApplicationsPage: forms }) => {
    // The roll charges the papers and the application fee; the form also charges the semester marksheet fee
    // (Rs. 50, Programmes & Branches). Semester 1 is not the final semester, so no consolidated or certificate fees.
    for (const e of cse) expect(e.total).toBe(e.line.fee + 50);
    expect(expectedFeeWarnings(SEMESTER)).toHaveLength(0);
    await forms.openForms(SEMESTER, 'CSE');
    await expect(forms.warnings).toHaveCount(0);
    // The rates on the left print the same "SEMESTER GRADE SHEET FEE 50"; the payment particulars are the last one.
    await expect(forms.feeLine('SEMESTER GRADE SHEET FEE', null, '50').last()).toBeVisible();
    await expect(forms.feeLine('CONSOLIDATED GRADE SHEET FEE', null, '--').last()).toBeVisible();
  });

  test('Regular lists the same forms; Arrear lists none, as nobody has an arrear in the first semester', async ({ examApplicationsPage: forms }) => {
    await forms.openForms(SEMESTER, 'CSE', 'Regular');
    await forms.expectList(cse);
    await forms.show(cycle, 'CSE', 'Arrear');
    await expect(forms.studentRows).toHaveCount(0);
    await expect(forms.detail.getByText('No student has papers of this kind on the saved roll.')).toBeVisible();
  });

  test('the form shows the student\'s details in full to a user with Full access', async ({ examApplicationsPage: forms }) => {
    await forms.openForms(SEMESTER, 'CSE');
    await expect(forms.detail.getByText('Addresses and contact details are left off these forms because you have Read access only.')).toHaveCount(0);
    await expect(forms.sheet.getByText(/^Phone No: \d+$/)).toBeVisible();
  });

  test('Print this form prints the chosen student\'s form alone; Print all prints one form for every student, in the list\'s order', async ({ examApplicationsPage: forms }) => {
    const [, second] = ece as [(typeof ece)[number], (typeof ece)[number]];
    await forms.openForms(SEMESTER, 'ECE');
    await forms.selectStudent(second.line.student.name);
    const one = await forms.print('this form');
    expect(one).toHaveLength(1);
    for (const text of [second.line.student.name.toUpperCase(), second.line.registerNo, ...second.courses.map((c) => c.code)]) expect(one[0]?.text).toContain(text);

    const all = await forms.print('all');
    expect(all.map((sheet, i) => sheet.text.includes(ece[i]?.line.registerNo ?? 'nobody') && sheet.text.includes(ece[i]?.line.student.name.toUpperCase() ?? 'nobody'))).toEqual(ece.map(() => true));
  });
});
