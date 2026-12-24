import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { EXAM_HALLS, TEMPORARY_HALL as temporary, availableSeats, seatNumberAt } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';

const [hallA, hallB, hallC] = EXAM_HALLS as readonly [(typeof EXAM_HALLS)[number], (typeof EXAM_HALLS)[number], (typeof EXAM_HALLS)[number]];

test.describe(`Exam Halls (SU-10), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  for (const h of EXAM_HALLS) {
    test(`${h.name} (${h.rows} x ${h.columns}, ${h.numberingOrder.toLowerCase()}, ${h.direction.toLowerCase()}) has the right layout (added, or verified when already there)`, async ({ examHallsPage: halls }, testInfo) => {
      const result = await halls.ensureHall(h);
      testInfo.annotations.push({ type: 'ensure', description: `${h.name}: ${result}` });
      await halls.expectForm(h);
    });
  }

  test('the list shows every hall with its seats and the seats still available', async ({ examHallsPage: halls }) => {
    await halls.open();
    for (const h of EXAM_HALLS) await halls.expectListRow(h);
  });

  test('a hall with fewer seats than grid cells leaves the last cells empty', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.select(hallB.name);
    // 6 x 5 grid, 28 seats: the last line is numbered backwards (curved), so the two empty cells are its first two.
    await expect(halls.seats).toHaveCount(28);
    await expect(halls.seat(6, 1)).toHaveCount(0);
    await expect(halls.seat(6, 2)).toHaveCount(0);
    await expect(halls.seat(6, 5)).toHaveText('26');
  });

  test('marking a seat damaged updates the capacity at once, and Cancel puts it back', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.select(hallA.name);
    await halls.expectCapacity(hallA);

    await halls.seat(1, 1).click();
    await expect(halls.seat(1, 1)).toHaveAttribute('aria-label', 'Seat 1, damaged');
    await expect(halls.status).toHaveText('EDITING');
    await expect(halls.capacity).toContainText('Damaged: 1');
    await expect(halls.capacity).toContainText(`Available capacity: ${hallA.occupants - 1}`);

    await halls.cancelButton.click();
    await halls.expectCapacity(hallA);
    await expect(halls.seat(1, 1)).toHaveAttribute('aria-pressed', 'false');
  });

  test('a damaged mark stays on its physical seat when the numbering order changes', async ({ examHallsPage: halls }) => {
    const { row, column } = hallC.damaged[0]!;
    await halls.open();
    await halls.select(hallC.name);
    const before = seatNumberAt(hallC, { row, column });
    await expect(halls.seat(row, column)).toHaveText(String(before));
    await expect(halls.seat(row, column)).toHaveAttribute('aria-pressed', 'true');

    await halls.choose('Numbering order', 'Horizontal');
    const after = seatNumberAt({ ...hallC, numberingOrder: 'Horizontal' }, { row, column });
    expect(after).not.toBe(before);
    await expect(halls.seat(row, column)).toHaveText(String(after));
    await expect(halls.seat(row, column)).toHaveAttribute('aria-pressed', 'true');
    await expect(halls.capacity).toContainText(`Available capacity: ${availableSeats(hallC)}`);

    await halls.cancelButton.click();
    await halls.expectForm(hallC);
  });

  test('rows and columns outside 1 to 50, or not whole numbers, are flagged and cannot be saved', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.select(hallA.name);

    await halls.rows.fill('0');
    await expect(halls.rowsProblem).toContainText('There must be at least 1 row');
    await expect(halls.saveButton).toBeDisabled();

    await halls.rows.fill('51');
    await expect(halls.rowsProblem).toContainText('There cannot be more than 50 rows');

    await halls.rows.fill('');
    await expect(halls.rowsProblem).toContainText('Enter the number of rows');

    await halls.rows.fill(String(hallA.rows));
    await expect(halls.rowsProblem).toHaveCount(0);

    await halls.columns.fill('2.5');
    await expect(halls.columnsProblem).toContainText('The number of columns must be a whole number');
    await expect(halls.saveButton).toBeDisabled();

    await halls.cancelButton.click();
    await halls.expectForm(hallA);
  });

  test('a hall without a name is refused', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.startNew();
    await halls.occupants.fill('20');
    await halls.saveButton.click();
    await halls.expectRefusal('Enter the hall name');
  });

  test('more occupants than seats on the grid is refused', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.startNew();
    await halls.name.fill('Hall TOO BIG');
    await halls.rows.fill('2');
    await halls.columns.fill('2');
    await halls.occupants.fill('5');
    await halls.saveButton.click();
    await halls.expectRefusal('The hall has only 4 seats (2 × 2)');
    await halls.open();
    await expect(halls.row('Hall TOO BIG')).toHaveCount(0);
  });

  test('a hall name that is already used is refused', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.startNew();
    await halls.name.fill(hallA.name);
    await halls.saveButton.click();
    await halls.expectRefusal('A hall with that name already exists.');
    await halls.open();
    await expect(halls.row(hallA.name)).toHaveCount(1);
  });

  test('Save and Cancel stay disabled until something changes', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.select(hallA.name);
    await expect(halls.saveButton).toBeDisabled();
    await expect(halls.cancelButton).toBeDisabled();
    await halls.name.fill('Changed name');
    await expect(halls.status).toHaveText('EDITING');
    await expect(halls.saveButton).toBeEnabled();
    await halls.cancelButton.click();
    await expect(halls.name).toHaveValue(hallA.name);
    await expect(halls.saveButton).toBeDisabled();
  });

  test('choosing another hall with unsaved edits asks first: Cancel stays, OK moves on', async ({ examHallsPage: halls }) => {
    await halls.open();
    await halls.select(hallA.name);
    await halls.occupants.fill('25');

    const cancelled = onceConfirm(halls.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await halls.hallButton(hallB.name).click();
    await cancelled;
    await expect(halls.name).toHaveValue(hallA.name);
    await expect(halls.occupants).toHaveValue('25');

    const accepted = onceConfirm(halls.page, (dialog) => dialog.accept());
    await halls.hallButton(hallB.name).click();
    await accepted;
    await expect(halls.name).toHaveValue(hallB.name);
    await halls.select(hallA.name);
    await halls.expectForm(hallA);
  });

  test('a hall can be added, edited and deleted, leaving the list as it was', async ({ examHallsPage: halls }) => {
    try {
      await halls.removeIfPresent(temporary.name);
      await halls.open();
      await halls.startNew();
      await halls.fillForm(temporary);
      await halls.save();
      await halls.open();
      await halls.expectListRow(temporary);
      await halls.select(temporary.name);
      await halls.expectForm(temporary);

      // Edit: horizontal numbering, curved, and one damaged seat.
      const edited = { ...temporary, numberingOrder: 'Horizontal' as const, direction: 'Curved' as const, damaged: [{ row: 2, column: 2 }] };
      await halls.choose('Numbering order', edited.numberingOrder);
      await halls.choose('Direction', edited.direction);
      await halls.setDamaged(2, 2, true);
      await halls.save();
      await halls.open();
      await halls.expectListRow(edited);
      await halls.select(temporary.name);
      await halls.expectForm(edited);

      // Delete: saying no keeps it, saying yes removes it.
      const cancelled = onceConfirm(halls.page, (dialog) => {
        expect(dialog.message()).toContain(temporary.name);
        return dialog.dismiss();
      });
      await halls.deleteButton.click();
      await cancelled;
      await expect(halls.row(temporary.name)).toHaveCount(1);
      await halls.deleteSelected();
      await expect(halls.row(temporary.name)).toHaveCount(0);
      await halls.open();
      await expect(halls.row(temporary.name)).toHaveCount(0);
    } finally {
      await halls.removeIfPresent(temporary.name);
    }
  });
});
