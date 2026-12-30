import { test, expect } from '../../fixtures/auth.fixture';
import { ExaminerAppointmentsPage } from '../../pages/exam-preparation/ExaminerAppointmentsPage';
import { SUPPLEMENTARY_CYCLE, cycleOfSemester, shortDate } from '../../test-data';
import {
  EXAMINER_MODE_VALUE,
  EXAMINER_REFUSALS,
  MAX_VALUATION_DATES,
  SPEC_SEMESTER,
  appointmentsOfSemester,
  examinerSubjectsOfSemester,
  nextRef,
  planAppointmentOf,
  refPattern,
  refusedAppointments,
  removePrompt,
  temporaryAppointment,
  temporaryEdited,
} from '../../test-data/exam-preparation/examiner-appointments.data';
import { unregisteredSubjects } from '../../test-data/exam-preparation/qp-codes.data';
import { onceConfirm } from '../../utils/confirm';
import { capturePrint } from '../../utils/print';
import { ensureExaminerAppointments } from '../../utils/ensure/ensureExaminerAppointments';

/**
 * Examiner Appointments (EP-06), against the rules the owner confirmed (2026-12-24):
 * - EP-06-R1: an examiner can be appointed only for a subject with students registered in the cycle;
 * - EP-06-R3: at most five valuation dates, no date and session twice, none before the letter date (its day is fine);
 * - EP-06-R5: the reference number reads <INST>/COE/<board>/<THRY|PRAC|THPR>/<year>/<nnn> (SUPPL/ before the year in a
 *   supplementary cycle), a running number unique in the cycle;
 * - EP-06-R8: the same examiner cannot be appointed twice for one subject in a cycle.
 *
 * Works in semester 1's cycle. The plan's appointments there are only verified; everything this spec adds is a second
 * examiner (Dr. P. Murugesan) for the semester's first theory paper, removed again in a finally. The screen is not
 * locked by publication, so a published cycle still takes appointments.
 */
const tmp = temporaryAppointment(SPEC_SEMESTER);
const edited = temporaryEdited(SPEC_SEMESTER);
const plan = planAppointmentOf(SPEC_SEMESTER);
const refused = refusedAppointments(SPEC_SEMESTER);
const cycle = cycleOfSemester(SPEC_SEMESTER);

test.describe('Examiner Appointments (EP-06)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Strays of an earlier, interrupted run would make the refusals below fail for the wrong reason.
    await new ExaminerAppointmentsPage(sharedPage).removeIfPresent(SPEC_SEMESTER, tmp.subject, tmp.examiner);
  });

  test.afterAll(async ({ sharedPage }) => {
    await new ExaminerAppointmentsPage(sharedPage).removeIfPresent(SPEC_SEMESTER, tmp.subject, tmp.examiner);
  });

  test(`ensure: semester ${SPEC_SEMESTER}'s planned appointments are there, one per subject`, async ({ sharedPage }, testInfo) => {
    const results = await ensureExaminerAppointments(sharedPage, SPEC_SEMESTER);
    for (const a of appointmentsOfSemester(SPEC_SEMESTER)) {
      testInfo.annotations.push({ type: 'ensure', description: `${a.subject.code} (${a.examiner.name}): ${results[a.subject.code]}` });
    }
    expect(Object.keys(results)).toHaveLength(appointmentsOfSemester(SPEC_SEMESTER).length);
  });

  test('only the subjects students registered for in the cycle are offered; subjects offered that year but not registered are not', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R1' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    await ex.openSemester(SPEC_SEMESTER);
    const registered = examinerSubjectsOfSemester(SPEC_SEMESTER);
    await expect(ex.subjectRows).toHaveCount(registered.length);
    for (const { subject, registered: n } of registered) await ex.expectSubject(subject, n);
    // The app gives no way to pick any other subject, so the server's refusal cannot be reached from the screen.
    for (const s of unregisteredSubjects(SPEC_SEMESTER)) await expect(ex.subjectRow(s.code), `${s.code} has no students in this cycle`).toHaveCount(0);
  });

  test('Print letter lays out the appointment order: reference, date, examiner, subject, valuation date and number of students', async ({ sharedPage }) => {
    const ex = new ExaminerAppointmentsPage(sharedPage);
    await ex.openSemester(SPEC_SEMESTER);
    await ex.selectSubject(plan.subject);
    const letter = await capturePrint(sharedPage, () => ex.card(plan.examiner).getByRole('button', { name: 'Print letter', exact: true }).click());
    const [valuation] = plan.dates as [(typeof plan.dates)[number]];
    for (const text of [
      'CONFIDENTIAL',
      'APPOINTMENT ORDER',
      `Ref. No. : ${plan.refNo}`,
      `Date : ${shortDate(plan.letterDate)}`,
      plan.examiner.name,
      `Course Code${plan.subject.code}`,
      `Course Name${plan.subject.name.toUpperCase()}`,
      `Date of Examinations${shortDate(valuation.date)} ${valuation.session}`,
      `Total Number of Students${plan.scripts}`,
      'Controller of Examinations',
    ]) {
      expect(letter, `the letter must say "${text}"`).toContain(text);
    }
  });

  test('the form takes at most five valuation dates, each forenoon or afternoon', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R3' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    await ex.openSemester(SPEC_SEMESTER);
    await ex.selectSubject(tmp.subject);
    await ex.startNew();
    await expect(ex.dateInputs).toHaveCount(MAX_VALUATION_DATES);
    await expect(ex.dateInput(MAX_VALUATION_DATES)).toHaveCount(0);
    await expect(ex.sessionSelect(0).locator('option')).toHaveText(['FN', 'AN']);
    await ex.cancelButton.click();
    await expect(ex.formLegend).toHaveCount(0);
  });

  test('a new appointment is proposed <INST>/COE/<board>/<mode>/<year>/<nnn>, and the mode part follows the "Valuation of" choice', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R5' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    await ex.openSemester(SPEC_SEMESTER);
    await ex.selectSubject(tmp.subject);
    await ex.startNew();
    await expect(ex.modeSelect).toHaveValue(EXAMINER_MODE_VALUE.Theory);
    await expect(ex.refInput).toHaveValue(refPattern(cycle, 'Theory'));
    await ex.modeSelect.selectOption(EXAMINER_MODE_VALUE.Practical);
    await expect(ex.refInput).toHaveValue(refPattern(cycle, 'Practical'));
    await ex.modeSelect.selectOption(EXAMINER_MODE_VALUE['Theory and practical']);
    await expect(ex.refInput).toHaveValue(refPattern(cycle, 'Theory and practical'));
    await ex.cancelButton.click();
    await expect(ex.card(tmp.examiner)).toHaveCount(0);
  });

  test('a saved proposed number is used up: the next appointment in the cycle is proposed the next running number', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R5' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    try {
      await ex.openSemester(SPEC_SEMESTER);
      await ex.selectSubject(tmp.subject);
      await ex.startNew();
      await ex.chooseExaminer(tmp.examiner);
      const proposed = await ex.refInput.inputValue();
      expect(proposed).toMatch(refPattern(cycle, 'Theory'));
      await ex.save();
      await expect(ex.card(tmp.examiner)).toContainText(proposed);

      await ex.openSemester(SPEC_SEMESTER);
      await ex.selectSubject(tmp.subject);
      await expect(ex.card(tmp.examiner)).toContainText(proposed);
      await ex.startNew();
      await expect(ex.refInput).toHaveValue(nextRef(proposed));
      await ex.cancelButton.click();
    } finally {
      await ex.removeIfPresent(SPEC_SEMESTER, tmp.subject, tmp.examiner);
    }
  });

  test('a supplementary cycle\'s proposed number carries SUPPL/ before the year', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R5' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!(await ex.hasCycle(SUPPLEMENTARY_CYCLE)), 'the supplementary exam has not been added yet (it follows semester 8)');
    await ex.showCycle(SUPPLEMENTARY_CYCLE);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip((await ex.subjectRows.count()) === 0, 'nobody is registered in the supplementary exam yet');
    await ex.subjectRows.first().click();
    await ex.startNew();
    await ex.modeSelect.selectOption(EXAMINER_MODE_VALUE.Theory);
    await expect(ex.refInput).toHaveValue(refPattern(SUPPLEMENTARY_CYCLE, 'Theory'));
    await ex.cancelButton.click();
  });

  test('add, edit and delete a second examiner for a subject; a valuation on the letter\'s own day is accepted', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R3' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    try {
      await ex.openSemester(SPEC_SEMESTER);
      await ex.selectSubject(tmp.subject);
      await ex.startNew();
      await ex.fillForm(tmp);
      await ex.save();
      await ex.expectCard(tmp);

      // The plan's examiner stays the first one listed; the subject's line counts the second.
      await ex.openSemester(SPEC_SEMESTER);
      await ex.expectSubjectAppointment(plan, plan.scripts, 1);
      await ex.selectSubject(tmp.subject);
      await ex.expectCard(tmp);
      await ex.startEdit(tmp.examiner);
      await ex.expectForm(tmp);
      await ex.fillForm(edited);
      await ex.save();
      await ex.expectCard(edited);

      await ex.openSemester(SPEC_SEMESTER);
      await ex.selectSubject(tmp.subject);
      await ex.expectCard(edited);
      await ex.startEdit(tmp.examiner);
      await ex.expectForm(edited);
      await ex.cancelButton.click();

      // "No" keeps the appointment; "Yes" removes it.
      let prompt = '';
      onceConfirm(sharedPage, async (d) => {
        prompt = d.message();
        await d.dismiss();
      });
      await ex.card(tmp.examiner).getByRole('button', { name: 'Delete', exact: true }).click();
      await expect.poll(() => prompt).toBe(removePrompt(tmp.examiner, tmp.subject));
      await expect(ex.card(tmp.examiner)).toHaveCount(1);
      onceConfirm(sharedPage, (d) => d.accept());
      await ex.card(tmp.examiner).getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(ex.card(tmp.examiner)).toHaveCount(0);

      await ex.openSemester(SPEC_SEMESTER);
      await ex.selectSubject(tmp.subject);
      await expect(ex.card(tmp.examiner)).toHaveCount(0);
      await ex.expectCard(plan);
    } finally {
      await ex.removeIfPresent(SPEC_SEMESTER, tmp.subject, tmp.examiner);
    }
  });

  test('the same examiner cannot be appointed twice for one subject in a cycle, and nothing is saved', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-06-R8' });
    const ex = new ExaminerAppointmentsPage(sharedPage);
    const again = refused.sameExaminer;
    await ex.openSemester(SPEC_SEMESTER);
    await ex.selectSubject(again.subject);
    await ex.startNew();
    await ex.fillForm(again);
    await ex.clickSave();
    await ex.expectRefusal(EXAMINER_REFUSALS.duplicateExaminer);
    await expect(ex.status).toHaveText('EDITING');

    await ex.openSemester(SPEC_SEMESTER);
    await ex.selectSubject(again.subject);
    await expect(ex.card(again.examiner)).toHaveCount(1);
    await ex.expectCard(plan);
    await expect(ex.appointments).not.toContainText(again.refNo);
  });

  const refusals = [
    { title: 'a valuation date before the letter date is refused', rule: 'EP-06-R3', data: refused.beforeLetter, message: EXAMINER_REFUSALS.dateBeforeLetter },
    { title: 'the same valuation date and session twice is refused', rule: 'EP-06-R3', data: refused.sameDateTwice, message: EXAMINER_REFUSALS.sameDateTwice },
    { title: 'a reference number already used in the cycle is refused', rule: 'EP-06-R5', data: refused.usedRef, message: EXAMINER_REFUSALS.duplicateRef },
  ] as const;

  for (const r of refusals) {
    test(`${r.title}, and nothing is saved`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: r.rule });
      const ex = new ExaminerAppointmentsPage(sharedPage);
      try {
        await ex.openSemester(SPEC_SEMESTER);
        await ex.selectSubject(r.data.subject);
        await ex.startNew();
        await ex.fillForm(r.data);
        await ex.clickSave();
        // Soft: a wrong message is an app finding, but the test still goes on to prove nothing was saved.
        await expect.soft(ex.page.getByRole('alert').filter({ hasText: r.message }).first()).toBeVisible();
        await expect(ex.status).toHaveText('EDITING');

        await ex.openSemester(SPEC_SEMESTER);
        await ex.selectSubject(r.data.subject);
        await expect(ex.card(r.data.examiner)).toHaveCount(0);
        await ex.expectCard(plan);
      } finally {
        await ex.removeIfPresent(SPEC_SEMESTER, r.data.subject, r.data.examiner);
      }
    });
  }
});
