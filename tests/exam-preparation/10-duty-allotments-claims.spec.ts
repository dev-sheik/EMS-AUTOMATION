import { test, expect } from '../../fixtures/auth.fixture';
import { DutyAllotmentsClaimsPage } from '../../pages/exam-preparation/DutyAllotmentsClaimsPage';
import {
  CAMP_OFFICER,
  CLAIM_DUTIES,
  CLASHING_DUTY,
  DAY_1,
  DAY_3,
  DUMMY_NUMBERING,
  DUTY_TEXT,
  KAVITHA,
  LAKSHMI,
  NO_QUANTITY_DUTY,
  NO_WORKING_DAY_RANGE,
  OTHER_CYCLE,
  RAMESH,
  RANGE,
  RANGE_DUTY,
  REVERSED_RANGE,
  RateAmounts,
  SPEC_CYCLE,
  SPEC_STAFF,
  SPEC_WINDOWS,
  TEMPORARY_DUTY,
  TEMPORARY_DUTY_EDITED,
  VENKATESH,
  claimOf,
  daysFrom,
  expectedClaims,
  money,
  printedLine,
  shownDate,
  workingDaysOf,
} from '../../test-data/exam-preparation/duty-allotments.data';
import { readSheetRows } from '../../utils/excel';
import { ensureExamHalls } from '../../utils/ensure/ensureExamHalls';
import { ensureExamSettings } from '../../utils/ensure/ensureExamSettings';
import { ensureHolidays } from '../../utils/ensure/ensureHolidays';
import { ensureStaff } from '../../utils/ensure/ensureStaff';

/**
 * Duty Allotments and Claims (EP-11), against the rules the owner confirmed (2026-12-24):
 * - EP-11-R1: a person has at most one duty in a date and session;
 * - EP-11-R2: a range of dates skips Sundays and full-day holidays; a range of only those is refused;
 * - EP-11-R3: a per-unit duty needs a quantity (at least 1); a per-day duty pays the half-day rate for one session, the
 *   full-day rate for both sessions of a day (twice the half-day rate when there is no full-day rate); D.A. alike;
 * - EP-11-R4: a duty without a rate counts as zero and is reported as missing a rate;
 * - EP-11-R6: a duty stays in its cycle; the claim statement lists, per person, each date, duty, hall, subject, quantity,
 *   claim and allowance, with totals and a grand total.
 * (EP-11-R5, the hall strength hint, is still DRAFT and not asserted.)
 *
 * Owner's choice: temporary records only. Everything this spec allots is deleted again (beforeAll and afterAll remove
 * any duty of its five people in its date windows), and the remuneration rates of its four duties are set for the run
 * and put back as they were in afterAll. Works in semester 7's end-semester cycle.
 */
const STRAY_CYCLES = [SPEC_CYCLE, OTHER_CYCLE];

let savedRates: Record<string, RateAmounts> | null = null;

test.describe('Duty Allotments and Claims (EP-11)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // The people, halls, holidays (for the ranges) and exam cycles the duties need.
    await ensureStaff(sharedPage);
    await ensureExamHalls(sharedPage);
    await ensureHolidays(sharedPage);
    await ensureExamSettings(sharedPage);
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    // Strays of an earlier, interrupted run would change the claims and trip the refusals for the wrong reason.
    for (const cycle of STRAY_CYCLES) for (const window of SPEC_WINDOWS) await du.removeStrays(cycle, window, SPEC_STAFF);
    // What the college had entered, read before anything is changed, so afterAll can put it back.
    savedRates = await du.readRates();
    await du.ensureSpecRates();
  });

  test.afterAll(async ({ sharedPage }) => {
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    for (const cycle of STRAY_CYCLES) for (const window of SPEC_WINDOWS) await du.removeStrays(cycle, window, SPEC_STAFF);
    if (savedRates) await du.writeRates(savedRates);
  });

  test('a duty is allotted and listed with its date, session, duty, hall and staff; then changed, and deleted after a declined prompt', async ({ sharedPage }) => {
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    try {
      await du.openWindow(SPEC_CYCLE, TEMPORARY_DUTY.date, TEMPORARY_DUTY.date);
      await expect(du.rowsOf(TEMPORARY_DUTY.staff)).toHaveCount(0);
      await du.startNew();
      await du.fillForm(TEMPORARY_DUTY);
      await du.save();
      await du.expectListed(TEMPORARY_DUTY);

      // Kept by the server: a fresh load lists it and opens it with the same values.
      await du.openWindow(SPEC_CYCLE, TEMPORARY_DUTY.date, TEMPORARY_DUTY.date);
      await du.expectListed(TEMPORARY_DUTY);
      await du.select(TEMPORARY_DUTY);
      await du.expectForm(TEMPORARY_DUTY);

      // Moved to the afternoon and another hall.
      await du.sessionSelect.selectOption(TEMPORARY_DUTY_EDITED.session);
      await du.chooseHall(TEMPORARY_DUTY_EDITED.hall);
      await du.save();
      await du.openWindow(SPEC_CYCLE, TEMPORARY_DUTY.date, TEMPORARY_DUTY.date);
      await du.expectListed(TEMPORARY_DUTY_EDITED);
      await expect(du.rowOf(TEMPORARY_DUTY)).toHaveCount(0);

      // "No" keeps it; "Yes" deletes it.
      await du.select(TEMPORARY_DUTY_EDITED);
      expect(await du.deleteOpen(false)).toBe(DUTY_TEXT.deletePrompt);
      await expect(du.rowOf(TEMPORARY_DUTY_EDITED)).toHaveCount(1);
      await du.deleteOpen(true);
      await expect(du.rowOf(TEMPORARY_DUTY_EDITED)).toHaveCount(0);
      await du.openWindow(SPEC_CYCLE, TEMPORARY_DUTY.date, TEMPORARY_DUTY.date);
      await expect(du.rowsOf(TEMPORARY_DUTY.staff)).toHaveCount(0);
    } finally {
      await du.removeStrays(SPEC_CYCLE, { from: TEMPORARY_DUTY.date, to: TEMPORARY_DUTY.date }, [TEMPORARY_DUTY.staff]);
    }
  });

  test('a person who already has a duty in a date and session cannot be given a second one then', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R1' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    const first = CLAIM_DUTIES[0]!;
    await du.openWindow(SPEC_CYCLE, first.date, first.date);
    testInfo.annotations.push({ type: 'ensure', description: `${first.staff.name} ${first.duty} ${first.date} ${first.session}: ${await du.ensureDuty(first)}` });

    await du.startNew();
    await du.fillForm(CLASHING_DUTY);
    await du.saveRefused(DUTY_TEXT.clash);
    await expect(du.errorBox).toContainText(DUTY_TEXT.clash);

    // Nothing was saved: she still has one duty in that session, the first one.
    await du.openWindow(SPEC_CYCLE, first.date, first.date);
    await expect(du.rowsAt(first.staff, first.date, first.session)).toHaveCount(1);
    await du.expectListed(first);
  });

  test('a per-unit duty is refused without a quantity, and with a quantity below 1', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R3' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    const d = NO_QUANTITY_DUTY;
    await du.openWindow(SPEC_CYCLE, d.date, d.date);
    await du.startNew();
    await du.fillForm(d);
    await expect(du.form.getByText('Quantity (required)', { exact: true })).toBeVisible();
    await du.saveRefused(DUTY_TEXT.needsQuantity(DUMMY_NUMBERING));

    await du.quantityInput.fill('0');
    await du.saveRefused(DUTY_TEXT.quantityTooSmall);
    await du.cancelButton.click();

    await du.openWindow(SPEC_CYCLE, d.date, d.date);
    await expect(du.rowsOf(d.staff)).toHaveCount(0);
  });

  test('a duty over a range of dates is allotted on each working day: the Sunday and the full-day holiday are skipped', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R2' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    const expected = workingDaysOf(RANGE.from, RANGE.to);
    try {
      await du.openWindow(SPEC_CYCLE, RANGE.from, RANGE.to);
      await du.startNew();
      await du.fillForm(RANGE_DUTY, RANGE.to);
      await du.save();
      await expect(du.form.getByText(DUTY_TEXT.rangeAdded(expected.length), { exact: true })).toBeVisible();

      await du.openWindow(SPEC_CYCLE, RANGE.from, RANGE.to);
      await expect(du.rowsOf(RANGE_DUTY.staff)).toHaveCount(expected.length);
      for (const day of expected) await du.expectListed({ ...RANGE_DUTY, date: day });
      for (const day of daysFrom(RANGE.from, RANGE.to).filter((d) => !expected.includes(d))) {
        await expect(du.rowsAt(RANGE_DUTY.staff, day, RANGE_DUTY.session), `${shownDate(day)} is a Sunday or a holiday`).toHaveCount(0);
      }

      // The same range again: every working day is taken already, so nothing is added (EP-11-R1).
      testInfo.annotations.push({ type: 'rule', description: 'EP-11-R1' });
      await du.startNew();
      await du.fillForm(RANGE_DUTY, RANGE.to);
      await du.saveRefused(DUTY_TEXT.clashEveryDay);
      await du.cancelButton.click();
      await du.openWindow(SPEC_CYCLE, RANGE.from, RANGE.to);
      await expect(du.rowsOf(RANGE_DUTY.staff)).toHaveCount(expected.length);
    } finally {
      await du.removeStrays(SPEC_CYCLE, RANGE, [RANGE_DUTY.staff]);
    }
  });

  test('a range made only of a Sunday and a holiday is refused, and so is a range whose last day comes before the first', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R2' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    expect(workingDaysOf(NO_WORKING_DAY_RANGE.from, NO_WORKING_DAY_RANGE.to), 'the data set range has no working day').toEqual([]);
    await du.openWindow(SPEC_CYCLE, REVERSED_RANGE.to, NO_WORKING_DAY_RANGE.to);
    await du.startNew();
    await du.fillForm({ ...RANGE_DUTY, date: NO_WORKING_DAY_RANGE.from }, NO_WORKING_DAY_RANGE.to);
    await du.saveRefused(DUTY_TEXT.noWorkingDay);

    await du.dateInput.fill(REVERSED_RANGE.from);
    await du.lastDayInput.fill(REVERSED_RANGE.to);
    await du.saveRefused(DUTY_TEXT.reversedRange);
    await du.cancelButton.click();

    await du.openWindow(SPEC_CYCLE, REVERSED_RANGE.to, NO_WORKING_DAY_RANGE.to);
    await expect(du.rowsOf(RANGE_DUTY.staff)).toHaveCount(0);
  });

  test('the claim duties are allotted: hall superintendent, squad, dummy numbering and a duty with no rate', async ({ sharedPage }, testInfo) => {
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    for (const d of CLAIM_DUTIES) {
      testInfo.annotations.push({ type: 'ensure', description: `${d.staff.name} ${d.duty} ${d.date} ${d.session}: ${await du.ensureDuty(d)}` });
    }
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    for (const d of CLAIM_DUTIES) await du.expectListed(d);
  });

  test('a per-day duty pays the half-day rate for one session and the full-day rate for both sessions of a day; D.A. alike', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R3' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    await du.showView('Claims');
    // Mrs. S. Kavitha: hall superintendent both sessions of day 1 (full day) and one session of day 2 (half day).
    const c = claimOf(KAVITHA);
    expect(await du.claimCells(KAVITHA)).toEqual([KAVITHA.name, KAVITHA.institution, String(c.lines.length), money(c.claim), money(c.allowance), money(c.total)]);
  });

  test('with no full-day rate set, both sessions of a day pay twice the half-day rate; D.A. alike', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R3' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    await du.showView('Claims');
    // Dr. N. Lakshmi: squad (half-day rates only) both sessions of day 1, one session of day 2.
    const c = claimOf(LAKSHMI);
    expect(await du.claimCells(LAKSHMI)).toEqual([LAKSHMI.name, LAKSHMI.institution, String(c.lines.length), money(c.claim), money(c.allowance), money(c.total)]);
  });

  test('a per-unit duty pays the quantity times the per-unit rate', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R3' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    await du.showView('Claims');
    const c = claimOf(VENKATESH);
    expect(await du.claimCells(VENKATESH)).toEqual([VENKATESH.name, VENKATESH.institution, String(c.lines.length), money(c.claim), money(c.allowance), money(c.total)]);
  });

  test('a duty without a rate counts as zero and is named as missing a rate', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R4' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    await du.showView('Claims');
    const c = claimOf(RAMESH);
    expect(c.missingRate).toBe(true);
    expect(await du.claimCells(RAMESH)).toEqual([RAMESH.name, RAMESH.institution, String(c.lines.length), money(0), money(0), money(0)]);
    expect(expectedClaims(CLAIM_DUTIES).missingRates).toEqual([CAMP_OFFICER]);
    await expect(du.missingRateWarning).toContainText(DutyAllotmentsClaimsPage.missingRateText([CAMP_OFFICER]));
  });

  test('the claim statement lists each date, duty, hall, subject, quantity, claim and allowance per person, with totals and a grand total', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R6' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    const expected = expectedClaims(CLAIM_DUTIES);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    await du.showView('Claims');
    await expect(du.grandTotal).toHaveText(money(expected.grandTotal));

    const sheets = await du.printClaimSheets();
    expect(sheets.map((s) => s.name).sort()).toEqual(expected.claims.map((c) => c.staff.name).sort());
    for (const c of expected.claims) {
      const sheet = sheets.find((s) => s.name === c.staff.name)!;
      const lines = sheet.rows.filter((r) => r.length === 9).map((r) => [r[1]!, ...r.slice(3)]);
      const sortKey = (l: string[]) => `${l[0]!.split('-').reverse().join('-')}|${l[1]}`;
      const want = c.lines.map(printedLine);
      expect(lines.sort((a, b) => sortKey(a).localeCompare(sortKey(b))), `${c.staff.name}: lines`).toEqual(want.sort((a, b) => sortKey(a).localeCompare(sortKey(b))));
      expect(sheet.rows.find((r) => r[0] === 'Total'), `${c.staff.name}: totals`).toEqual(['Total', money(c.claim), money(c.allowance)]);
      expect(sheet.rows.find((r) => r[0] === 'Amount payable'), `${c.staff.name}: amount payable`).toEqual(['Amount payable', money(c.total)]);
    }
  });

  test('Export gives a workbook with the cycle\'s duties, the claims with their grand total, and the abstract counting every duty', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R6' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    const download = await du.exportFile();
    expect(download.suggestedFilename()).toBe('exam-duties.xlsx');

    const duties = await readSheetRows(download, 'Duties');
    expect(duties[0]?.[0]).toBe(`Exam duty allotments: ${SPEC_CYCLE.name}`);
    const listed = duties.filter((r) => /^\d+$/.test(r[0] ?? '')).map((r) => r.slice(1).join(' | '));
    const expected = CLAIM_DUTIES.map((d) => [d.date, d.session === 'FORENOON' ? 'FN' : 'AN', d.duty, d.hall, d.staff.name, d.staff.institution, d.subject?.code ?? '', d.quantity ?? ''].join(' | '));
    expect(listed.sort()).toEqual(expected.sort());

    const claims = await readSheetRows(download, 'Claims');
    const wanted = expectedClaims(CLAIM_DUTIES);
    for (const c of wanted.claims) {
      const total = claims.find((r) => r[0] === `${c.staff.name}: total`) ?? [];
      expect(total.slice(-3).map(Number), `${c.staff.name}: claim, allowance, total`).toEqual([c.claim, c.allowance, c.total]);
    }
    expect(Number(claims.find((r) => r[0] === 'All staff')?.at(-1))).toBe(wanted.grandTotal);

    const abstract = await readSheetRows(download, 'Abstract');
    expect(Number(abstract.at(-1)?.at(-1))).toBe(CLAIM_DUTIES.length);
  });

  test('a duty stays in its own exam cycle: another cycle does not list it', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R6' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    await du.openWindow(OTHER_CYCLE, DAY_1, DAY_3);
    for (const person of SPEC_STAFF) await expect(du.rowsOf(person), `${person.name} has no duty in ${OTHER_CYCLE.name}`).toHaveCount(0);
    await du.openWindow(SPEC_CYCLE, DAY_1, DAY_3);
    for (const d of CLAIM_DUTIES) await du.expectListed(d);
  });

  // Expected to fail on the app at 5d09268: the database keeps a person's duties unique per cycle, date and session, so
  // the same person can be put on duty in the same session through another cycle. A person cannot be in two places.
  test('a person on duty in a date and session cannot be given a duty then in another exam cycle either', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-11-R1' });
    const du = new DutyAllotmentsClaimsPage(sharedPage);
    const first = CLAIM_DUTIES[0]!;
    try {
      await du.openWindow(OTHER_CYCLE, first.date, first.date);
      await du.startNew();
      await du.fillForm(first);
      await du.saveRefused(DUTY_TEXT.clash);
      await du.cancelButton.click();
      await du.openWindow(OTHER_CYCLE, first.date, first.date);
      await expect(du.rowsOf(first.staff)).toHaveCount(0);
    } finally {
      await du.removeStrays(OTHER_CYCLE, { from: first.date, to: first.date }, [first.staff]);
    }
  });
});
