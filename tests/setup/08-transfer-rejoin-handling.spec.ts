import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { BATCH2022, BREAKS, MOVEMENTS, MOVEMENT_SEMESTER, MOVING_STUDENT as student, breakExam, expectedRegisterNo, BREAK_FROM_SEMESTER, rejoinExam, rejoinMovement } from '../../test-data';
import { currentBatchSemester, waitingForExam } from '../../utils/flow/batchSemester';
import { StudentsPage } from '../../pages/setup/StudentsPage';
import { ensureBreak, ensureRejoin } from '../../utils/ensure/ensureClasses';
import { ensureStudents } from '../../utils/ensure/ensureStudents';
import { onceConfirm } from '../../utils/confirm';

const year = BATCH2022.year;
const [firstMove] = MOVEMENTS;

test.describe(`Transfer and Rejoin Handling (SU-09), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // The moves are events of semester 7 in the batch's life (see MOVEMENT_SEMESTER): recorded earlier, they would take
    // the student off the nominal rolls of semesters 1 to 6. Until the batch gets there this module waits; the full
    // flow records the moves at the start of semester 7.
    const semester = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test: see the comment above
    test.skip(
      semester === null || semester < MOVEMENT_SEMESTER,
      `batch ${BATCH_YEAR} is at semester ${semester ?? 'none'}; transfers and the rejoin happen in semester ${MOVEMENT_SEMESTER}`,
    );
    // The moving student is one of the batch-2022 students, who need their branches and institution code first.
    await ensureStudents(sharedPage);
  });

  for (const m of MOVEMENTS) {
    test(`${m.reference}: ${m.type.toLowerCase()} ${m.from} to ${m.to} is in the history (recorded, or verified when already there)`, async ({ transferRejoinPage: moves }, testInfo) => {
      const result = await moves.ensureMovement(m);
      testInfo.annotations.push({ type: 'ensure', description: `${m.reference}: ${result}` });
      await moves.expectHistory(m);
    });
  }

  test('after the moves the student is back in the original branch, active, with the same register number', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    expect(await moves.findStudent(student.name, year)).toBe(student.branch);
    await moves.select(student.name);
    await expect(moves.detail('Status')).toHaveText('Alive');
    await expect(moves.detail('Admission no.')).toHaveText(student.admissionNo);
    await expect(moves.detail('Register no.')).toHaveText(expectedRegisterNo(student));
  });

  test('the history lists every move, newest first, with where the student came from and went to', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    for (const m of MOVEMENTS) await moves.expectHistory(m);
    const first = moves.historyRows.first();
    await expect(first).toContainText(MOVEMENTS.at(-1)!.reference);
  });

  test('students are listed for the chosen year and branch, and only for that branch', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.show(year, 'CSE');
    await expect(moves.studentButton(student.name)).toBeVisible();
    await moves.show(year, 'ECE');
    await expect(moves.studentButton(student.name)).toHaveCount(0);
    await expect(moves.studentButton('Suresh Babu')).toBeVisible();
  });

  test('an active student is offered a transfer, with the form filled from where they are now', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    await expect(moves.page.getByText('Record a transfer')).toBeVisible();
    await expect(moves.transferButton).toBeVisible();
    await expect(moves.rejoinButton).toHaveCount(0);
    await expect(moves.toYear).toHaveValue(String(year));
    expect(await moves.toBranch.evaluate((el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent)).toContain(BATCH2022.branches[0].name);
  });

  test('a transfer to the year and branch the student is already in is refused, and nothing is recorded', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    const before = await moves.historyRows.count();
    await moves.submit('Transfer');
    await moves.expectRefusal('The student is already in that academic year and branch.');
    await expect(moves.historyRows).toHaveCount(before);
  });

  test('a semester above 20 and an empty date are refused', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    const before = await moves.historyRows.count();

    await moves.semester.fill('25');
    await moves.submit('Transfer');
    await moves.expectRefusal('The semester cannot be more than 20');

    await moves.semester.fill('');
    await moves.date.fill('');
    await moves.submit('Transfer');
    await moves.expectRefusal('Choose the date');
    await expect(moves.historyRows).toHaveCount(before);
  });

  test('saying no to the confirmation records nothing and moves nobody', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    const before = await moves.historyRows.count();
    await moves.toBranch.selectOption({ label: await moves.toBranch.locator('option').evaluateAll((os, name) => (os as HTMLOptionElement[]).map((o) => o.textContent ?? '').find((t) => t.startsWith(name)) ?? '', BATCH2022.branches[1].name) });
    await moves.reference.fill('E2E-NO-001');

    const cancelled = onceConfirm(moves.page, (dialog) => {
      expect(dialog.message()).toBe(`Transfer ${student.name}? This moves the student to the chosen year and branch.`);
      return dialog.dismiss();
    });
    await moves.transferButton.click();
    await cancelled;
    await expect(moves.done).toHaveCount(0);
    await expect(moves.historyRows).toHaveCount(before);
    await moves.open();
    expect(await moves.findStudent(student.name, year)).toBe(student.branch);
  });

  test('a student on a break is offered a rejoin instead, and is put back to active afterwards', async ({ transferRejoinPage: moves }) => {
    const students = new StudentsPage(moves.page);
    try {
      await students.changeStatus(student, 'Break', BREAK_FROM_SEMESTER);
      await moves.open();
      await moves.findStudent(student.name, year);
      await expect(moves.studentButton(student.name).locator('xpath=following-sibling::span')).toHaveText('(break)');
      await moves.select(student.name);
      await expect(moves.detail('Status')).toHaveText('Break');
      await expect(moves.page.getByText('Record a rejoin')).toBeVisible();
      await expect(moves.rejoinButton).toBeVisible();
      await expect(moves.transferButton).toHaveCount(0);
    } finally {
      await students.changeStatus(student, 'Alive');
    }
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    await expect(moves.detail('Status')).toHaveText('Alive');
    await expect(moves.page.getByText('Record a transfer')).toBeVisible();
  });

  test('the first recorded move keeps the reference and remarks that were typed', async ({ transferRejoinPage: moves }) => {
    await moves.open();
    await moves.findStudent(student.name, year);
    await moves.select(student.name);
    await expect(moves.historyRow(firstMove!.reference)).toContainText(firstMove!.remarks);
  });
});

/** A year away from college: the student leaves their batch and comes back with the one below, when the college gets there. */
test.describe("Transfer and Rejoin Handling (SU-09), a year's break and the rejoin with the junior batch", () => {
  test.describe.configure({ mode: 'serial' });

  for (const b of BREAKS) {
    const who = b.student;

    test(`${who.name} of batch ${who.batch} is on a break from semester ${b.breakFrom} (recorded, or verified when already there)`, async ({ sharedPage }, testInfo) => {
      const waiting = await waitingForExam(sharedPage, breakExam(b), `${who.name} leaves`);
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(waiting !== null, waiting ?? '');
      test.slow(); // the students of the batch are checked first
      testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(await ensureBreak(sharedPage, b)) });
    });

    test(`${who.name} rejoins with batch ${b.toBatch} in semester ${b.rejoinSemester}: active there with the old register number, and no longer on batch ${who.batch}'s list`, async ({ sharedPage, transferRejoinPage: moves }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'SU-09-R9' }, { type: 'rule', description: 'SH-REG-R10' });
      const waiting = await waitingForExam(sharedPage, rejoinExam(b), `${who.name} comes back`);
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(waiting !== null, waiting ?? '');
      test.slow(); // the students of both batches are checked first
      testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(await ensureRejoin(sharedPage, b)) });

      await moves.open();
      await moves.show(b.toBatch, who.branch);
      await moves.select(who.name);
      await expect(moves.detail('Status')).toHaveText('Alive');
      await expect(moves.detail('Register no.')).toHaveText(expectedRegisterNo(who));
      await moves.expectHistory(rejoinMovement(b));
      await moves.show(who.batch, who.branch);
      await expect(moves.studentButton(who.name)).toHaveCount(0);
    });
  }
});
