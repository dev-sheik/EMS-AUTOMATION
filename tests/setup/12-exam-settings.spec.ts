import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { EXAM_CYCLES, EXAM_SETTINGS, FIRST_CYCLE, SUPPLEMENTARY_CYCLE } from '../../test-data';
import { CYCLES_GROUP } from '../../pages/setup/ExamSettingsPage';
import { onceConfirm } from '../../utils/confirm';

const groupOf = (name: string) => EXAM_SETTINGS.find((g) => g.group === name)!;
const REGISTRATION = 'Registration';
const PRECISION = 'Marks and grading precision';
const PROCESSING = 'Exam processing';

test.describe(`Exam Settings (SU-13), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test('the eight settings groups are listed, with Exam cycles first', async ({ examSettingsPage: exam }) => {
    await exam.open();
    for (const group of [CYCLES_GROUP, REGISTRATION, 'Timetable', PRECISION, PROCESSING, 'Question paper letters', 'Grade sheets', 'Special result grades']) {
      await expect(exam.groupButton(group)).toBeVisible();
    }
    await expect(exam.groupButton(CYCLES_GROUP)).toHaveAttribute('aria-current', 'true');
  });

  for (const c of EXAM_CYCLES) {
    test(`exam cycle "${c.name}" is there (added, or verified when already there)`, async ({ examSettingsPage: exam }, testInfo) => {
      const result = await exam.ensureCycle(c);
      testInfo.annotations.push({ type: 'ensure', description: `${c.name}: ${result}` });
      await exam.expectCycleRow(c);
    });
  }

  for (const data of EXAM_SETTINGS) {
    test(`${data.group} hold the right values (saved, or verified when already there)`, async ({ examSettingsPage: exam }, testInfo) => {
      const result = await exam.ensureGroup(data);
      testInfo.annotations.push({ type: 'ensure', description: `${data.group}: ${result}` });
      await exam.expectValues(data.values);
    });
  }

  test('exactly one cycle is current, and it is one of the batch\'s cycles', async ({ examSettingsPage: exam }) => {
    // Which one moves on as the batch goes through its semesters, ending with the supplementary exam;
    // a fresh system starts at semester 1.
    await exam.openFresh(CYCLES_GROUP);
    const current = await exam.currentCycleName();
    expect([...EXAM_CYCLES, SUPPLEMENTARY_CYCLE].map((c) => c.name), `the current cycle "${current}" should be one of batch ${BATCH_YEAR}'s`).toContain(current);
    await expect(exam.saveButton).toHaveCount(0);
  });

  test('another cycle can be made current, and the original is made current again afterwards', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(CYCLES_GROUP);
    const original = { name: await exam.currentCycleName() };
    // Any other semester's cycle will do; the last one is never the current cycle until the batch's final semester.
    const other = EXAM_CYCLES.find((c) => c.name !== original.name)!;
    try {
      await exam.makeCurrent(other);
      await expect(exam.currentCycleRows).toHaveCount(1);
      await expect(exam.cycleRow(other).getByRole('cell').nth(4)).toHaveText('Current');
      await expect(exam.cycleRow(original).getByRole('cell').nth(4)).toHaveText('Make current');

      await exam.openFresh(CYCLES_GROUP);
      await expect(exam.cycleRow(other).getByRole('cell').nth(4)).toHaveText('Current');
    } finally {
      await exam.ensureCurrent(original);
    }
    await exam.openFresh(CYCLES_GROUP);
    expect(await exam.currentCycleName()).toBe(original.name);
    await exam.expectCycleRow(other, false);
  });

  test('a cycle for a year, semester and term that already exist is refused', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(CYCLES_GROUP);
    await exam.fillCycle({ year: FIRST_CYCLE.year, semester: FIRST_CYCLE.semester, term: FIRST_CYCLE.term, name: 'DUPLICATE CYCLE' }, false);
    await exam.addCycleButton.click();
    await exam.expectRefusal('That year, semester and term already exists.');
    await exam.openFresh(CYCLES_GROUP);
    await expect(exam.cycleRow({ name: 'DUPLICATE CYCLE' })).toHaveCount(0);
  });

  test('a cycle year outside 2000 to 2100, a missing year and a missing name are refused', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(CYCLES_GROUP);
    await exam.fillCycle({ year: 1999, semester: 'Even', term: 'End semester', name: 'TOO EARLY' }, false);
    await exam.addCycleButton.click();
    await exam.expectRefusal('The year must be 2000 or later');

    await exam.cycleYear.fill('2101');
    await exam.addCycleButton.click();
    await exam.expectRefusal('The year must be 2100 or earlier');

    await exam.cycleYear.fill('');
    await exam.addCycleButton.click();
    await exam.expectRefusal('Enter the year');

    await exam.cycleYear.fill('2027');
    await exam.cycleName.fill('');
    await exam.addCycleButton.click();
    await exam.expectRefusal('Enter a name for the cycle');

    await exam.openFresh(CYCLES_GROUP);
    await expect(exam.cycleRow({ name: 'TOO EARLY' })).toHaveCount(0);
  });

  test('choosing the supplementary term renames the default cycle name to match', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(CYCLES_GROUP);
    await expect(exam.cycleName).toHaveValue('END SEMESTER');
    await exam.cycleTerm.selectOption({ label: 'Supplementary' });
    await expect(exam.cycleName).toHaveValue('SUPPLEMENTARY');
    await exam.cycleTerm.selectOption({ label: 'End semester' });
    await expect(exam.cycleName).toHaveValue('END SEMESTER');
  });

  test('the question paper letter wording is filled in, ready for appointment orders', async ({ examSettingsPage: exam }) => {
    await exam.openFresh('Question paper letters');
    await expect(exam.field('Question paper submission instructions')).toContainText('CONFIDENTIAL');
    await expect(exam.field('Remuneration instructions')).not.toBeEmpty();
  });

  test('a number above its maximum, a negative or a fraction cannot be typed', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(REGISTRATION);
    const label = 'Additional credit courses offered per semester';
    const wanted = String(groupOf(REGISTRATION).values[label]);
    await exam.field(label).fill('25');
    await expect(exam.field(label)).toHaveValue(wanted);
    await exam.field(label).fill('-1');
    await expect(exam.field(label)).toHaveValue(wanted);
    await exam.field(label).fill('2.5');
    await expect(exam.field(label)).toHaveValue(wanted);
    await expect(exam.saveButton).toBeDisabled();
  });

  test('a number below its minimum, or left empty, is refused and nothing is saved', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(PROCESSING);
    await exam.field('Answer scripts per cover').fill('0');
    await exam.saveButton.click();
    await exam.expectRefusal('Answer scripts per cover: Must be at least 1');

    await exam.openFresh(PRECISION);
    await exam.field('Decimal places in grade point (1 to 3)').fill('0');
    await exam.field('Decimal places in total marks (0 to 2)').fill('');
    await exam.saveButton.click();
    await exam.expectRefusal('Decimal places in grade point (1 to 3): Must be at least 1');
    await exam.expectRefusal('Decimal places in total marks (0 to 2): Enter a number');

    await exam.openFresh(PROCESSING);
    await exam.expectValues(groupOf(PROCESSING).values);
    await exam.openFresh(PRECISION);
    await exam.expectValues(groupOf(PRECISION).values);
  });

  test('a grade letter takes at most 6 characters', async ({ examSettingsPage: exam }) => {
    await exam.openFresh('Special result grades');
    await exam.field('Withdraw').fill('ABCDEFGH');
    await expect(exam.field('Withdraw')).toHaveValue('ABCDEF');
    await exam.cancelButton.click();
    await expect(exam.field('Withdraw')).toHaveValue('W');
  });

  test('Save and Cancel stay disabled until something changes, and Cancel puts the value back', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(REGISTRATION);
    await expect(exam.saveButton).toBeDisabled();
    await expect(exam.cancelButton).toBeDisabled();
    await exam.set('Enrol regular and arrear subjects mandatorily', false);
    await expect(exam.status).toHaveText('EDITING');
    await expect(exam.saveButton).toBeEnabled();
    await exam.cancelButton.click();
    expect(await exam.read('Enrol regular and arrear subjects mandatorily')).toBe(true);
    await expect(exam.saveButton).toBeDisabled();
  });

  test('changing group with unsaved edits asks first: Cancel stays, OK discards', async ({ examSettingsPage: exam }) => {
    await exam.openFresh(REGISTRATION);
    await exam.field('Additional credit courses offered per semester').fill('7');

    const cancelled = onceConfirm(exam.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await exam.groupButton('Timetable').click();
    await cancelled;
    await expect(exam.groupButton(REGISTRATION)).toHaveAttribute('aria-current', 'true');
    await expect(exam.field('Additional credit courses offered per semester')).toHaveValue('7');

    const accepted = onceConfirm(exam.page, (dialog) => dialog.accept());
    await exam.groupButton('Timetable').click();
    await accepted;
    await expect(exam.groupButton('Timetable')).toHaveAttribute('aria-current', 'true');
    await exam.openGroup(REGISTRATION);
    await expect(exam.field('Additional credit courses offered per semester')).toHaveValue('2');
  });

  test('a changed setting is kept after a reload, and put back afterwards', async ({ examSettingsPage: exam }) => {
    const label = 'Decimal places in GPA (1 to 3)';
    const original = groupOf(PRECISION).values[label] as number;
    try {
      await exam.openFresh(PRECISION);
      await exam.field(label).fill('3');
      await exam.save();
      await exam.openFresh(PRECISION);
      expect(await exam.read(label)).toBe(3);
    } finally {
      await exam.openFresh(PRECISION);
      await exam.set(label, original);
      if (await exam.saveButton.isEnabled()) await exam.save();
    }
    await exam.openFresh(PRECISION);
    await exam.expectValues(groupOf(PRECISION).values);
  });
});
