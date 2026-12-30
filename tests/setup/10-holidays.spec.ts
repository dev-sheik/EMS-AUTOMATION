import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { HOLIDAYS, HOLIDAY_YEAR as year, SUNDAY_NATURE, TEMPORARY_HOLIDAY as temporary, displayDate, hoursText, sundaysOf, weekdayOf } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';

const [annualDay, gandhi] = HOLIDAYS as readonly [(typeof HOLIDAYS)[number], (typeof HOLIDAYS)[number], ...(typeof HOLIDAYS)[number][]];
const deepavali = HOLIDAYS.find((h) => h.nature === 'Deepavali')!;
const sundays = sundaysOf(year);

test.describe(`Holidays (SU-11), batch ${BATCH_YEAR}, year ${year}`, () => {
  test.describe.configure({ mode: 'serial' });

  for (const h of HOLIDAYS) {
    test(`${displayDate(h.date)} ${h.nature} (${hoursText(h)}) is a holiday (added, or verified when already there)`, async ({ holidaysPage: holidays }, testInfo) => {
      const result = await holidays.ensureHoliday(h);
      testInfo.annotations.push({ type: 'ensure', description: `${h.date} ${h.nature}: ${result}` });
      await holidays.expectRow(h);
    });
  }

  test(`every Sunday of ${year} is a full-day holiday (added with "Add all Sundays", or verified when already there)`, async ({ holidaysPage: holidays }, testInfo) => {
    const result = await holidays.ensureSundays();
    testInfo.annotations.push({ type: 'ensure', description: `Sundays of ${year}: ${result}` });
    for (const date of sundays.filter((d) => d !== deepavali.date)) {
      await holidays.expectRow({ date, nature: SUNDAY_NATURE, fullDay: true, periods: [] });
    }
  });

  test('a Sunday that already held another holiday keeps it when all Sundays are added', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    expect(weekdayOf(deepavali.date)).toBe('Sunday');
    await holidays.expectRow(deepavali);
  });

  test('"Add all Sundays" a second time adds nothing', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    const before = await holidays.listedDates();
    await holidays.addAllSundays();
    await holidays.open();
    expect(await holidays.listedDates()).toEqual(before);
    await holidays.expectRow(deepavali);
  });

  test('the list is in date order, and shows the weekday and the hours of each holiday', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    const dates = await holidays.listedDates();
    expect(dates).toEqual([...dates].sort());
    for (const h of HOLIDAYS) await holidays.expectRow(h);
    await expect(holidays.row(annualDay.date).getByRole('cell').nth(4)).toHaveText('I, II, III, IV');
  });

  test('another year shows its own holidays, not this one', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.showYear(year - 1);
    await expect(holidays.row(gandhi.date)).toHaveCount(0);
    await holidays.showYear(year);
    await expect(holidays.row(gandhi.date)).toHaveCount(1);
  });

  test('Full switches off the period boxes, and unticking it lets periods be chosen', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.select(gandhi.date);
    await expect(holidays.fullBox).toBeChecked();
    await expect(holidays.periodBox(1)).toBeDisabled();

    await holidays.fullBox.uncheck();
    await expect(holidays.periodBox(1)).toBeEnabled();
    await holidays.periodBox(3).check();
    await holidays.periodBox(1).check();
    await holidays.fullBox.check();
    await expect(holidays.periodBox(1)).not.toBeChecked();
    await expect(holidays.periodBox(3)).not.toBeChecked();
    // Back to what was saved, so there is nothing left to save or cancel.
    await holidays.expectForm(gandhi);
    await expect(holidays.saveButton).toBeDisabled();
  });

  test('a holiday without a nature is refused', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.startNew();
    await holidays.date.fill(temporary.date);
    await holidays.saveButton.click();
    await holidays.expectRefusal('Enter the nature of the holiday');
  });

  test('a part-day holiday without any period is refused', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.startNew();
    await holidays.date.fill(temporary.date);
    await holidays.nature.fill('No periods chosen');
    await holidays.fullBox.uncheck();
    await holidays.saveButton.click();
    await holidays.expectRefusal('Choose the periods this holiday covers, or tick Full');
    await holidays.open();
    await expect(holidays.row(temporary.date)).toHaveCount(0);
  });

  test('a holiday without a date is refused', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.startNew();
    await holidays.date.fill('');
    await holidays.nature.fill('No date');
    await holidays.saveButton.click();
    await holidays.expectRefusal('Choose the date');
  });

  test('a date that already has a holiday is refused', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.startNew();
    await holidays.date.fill(gandhi.date);
    await holidays.nature.fill('Second holiday on the same day');
    await holidays.saveButton.click();
    await holidays.expectRefusal('That date already has a holiday. Edit it instead.');
    await holidays.open();
    await holidays.expectRow(gandhi);
  });

  test('Save and Cancel stay disabled until something changes, and Cancel puts the values back', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.select(gandhi.date);
    await expect(holidays.saveButton).toBeDisabled();
    await expect(holidays.cancelButton).toBeDisabled();
    await holidays.nature.fill('Something else');
    await expect(holidays.status).toHaveText('EDITING');
    await expect(holidays.saveButton).toBeEnabled();
    await holidays.cancelButton.click();
    await expect(holidays.nature).toHaveValue(gandhi.nature);
    await expect(holidays.saveButton).toBeDisabled();
  });

  test('choosing another holiday with unsaved edits asks first: Cancel stays, OK moves on', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    await holidays.select(gandhi.date);
    await holidays.nature.fill('Unsaved text');

    const cancelled = onceConfirm(holidays.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await holidays.dateButton(annualDay.date).click();
    await cancelled;
    await expect(holidays.date).toHaveValue(gandhi.date);
    await expect(holidays.nature).toHaveValue('Unsaved text');

    const accepted = onceConfirm(holidays.page, (dialog) => dialog.accept());
    await holidays.dateButton(annualDay.date).click();
    await accepted;
    await expect(holidays.date).toHaveValue(annualDay.date);
    await holidays.select(gandhi.date);
    await holidays.expectForm(gandhi);
  });

  test('a holiday can be added, edited and deleted, leaving the list as it was', async ({ holidaysPage: holidays }) => {
    try {
      await holidays.removeIfPresent(temporary.date);
      await holidays.open();
      const before = await holidays.listedDates();
      await holidays.startNew();
      await holidays.fillForm(temporary);
      await holidays.save();
      await holidays.open();
      await holidays.expectRow(temporary);
      await holidays.select(temporary.date);
      await holidays.expectForm(temporary);

      // Edit: a new nature, and only periods I and II.
      const edited = { ...temporary, nature: 'Temporary Holiday (forenoon)', fullDay: false, periods: [1, 2] };
      await holidays.nature.fill(edited.nature);
      await holidays.fullBox.uncheck();
      await holidays.periodBox(1).check();
      await holidays.periodBox(2).check();
      await holidays.save();
      await holidays.open();
      await holidays.expectRow(edited);
      await holidays.select(temporary.date);
      await holidays.expectForm(edited);

      // Delete: saying no keeps it, saying yes removes it.
      const cancelled = onceConfirm(holidays.page, (dialog) => {
        expect(dialog.message()).toBe(`Delete the holiday on ${displayDate(temporary.date)}? This cannot be undone.`);
        return dialog.dismiss();
      });
      await holidays.deleteButton.click();
      await cancelled;
      await expect(holidays.row(temporary.date)).toHaveCount(1);
      await holidays.deleteSelected();
      await expect(holidays.row(temporary.date)).toHaveCount(0);
      await holidays.open();
      expect(await holidays.listedDates()).toEqual(before);
    } finally {
      await holidays.removeIfPresent(temporary.date);
    }
  });

  test('the printed list has every holiday of the year in date order with its day, nature and hours', async ({ holidaysPage: holidays }) => {
    await holidays.open();
    const listed = await holidays.listedDates();
    const printed = await holidays.printList();
    expect(printed.headings).toEqual(['List of Holidays', `Year ${year}`]);
    expect(printed.rows.map((r) => r[1])).toEqual(listed.map(displayDate));
    expect(printed.rows.map((r) => r[0])).toEqual(listed.map((_, i) => String(i + 1)));
    for (const h of HOLIDAYS) expect(printed.rows.map((r) => r.slice(1))).toContainEqual([displayDate(h.date), weekdayOf(h.date), h.nature, hoursText(h)]);
  });
});
