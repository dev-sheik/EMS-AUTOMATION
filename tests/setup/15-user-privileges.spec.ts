import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { UserPrivilegesPage } from '../../pages/setup/UserPrivilegesPage';
import { ADMIN_LOGIN_ID, APP_USERS, DENIED_MODULES, ENDED_OVERRIDES, NO_ACCESS, SEEDED_ROLES, USER_EDIT, USER_REFUSALS as refuse } from '../../test-data/setup/user-privileges.data';
import { DashboardPage } from '../../pages/DashboardPage';
import { StaffPage } from '../../pages/setup/StaffPage';
import { StudentsPage } from '../../pages/setup/StudentsPage';
import { PRIVATE_STAFF_FIELDS, PRIVATE_STUDENT_DETAILS, TEMPORARY_STAFF, TEMPORARY_STUDENT } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';
import { ensureStaff } from '../../utils/ensure/ensureStaff';
import { ensureStudents } from '../../utils/ensure/ensureStudents';
import { asReadOnlyUser, serverAnswer } from '../../utils/readOnlyUser';

/**
 * User Privileges (SU-16). Users cannot be deleted, so nothing here creates an account beyond the two of the data set
 * (neither can sign in), every refused save is made inactive first in case it were ever accepted, and the
 * administrator's own account is only looked at in the list, never opened or saved.
 */
const [coe, examCell] = APP_USERS as readonly [(typeof APP_USERS)[number], (typeof APP_USERS)[number]];

test.describe(`User Privileges (SU-16), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  for (const u of APP_USERS) {
    test(`${u.loginId} (${u.roles.join(', ')}, ${u.status.toLowerCase()}) has the right account, roles and access (added, or verified when already there)`, async ({ sharedPage }, testInfo) => {
      const users = new UserPrivilegesPage(sharedPage);
      const result = await users.ensureUser(u);
      testInfo.annotations.push({ type: 'ensure', description: `${u.loginId}: ${result}` });
      await users.expectForm(u);
    });
  }

  test('the list shows every account with its status, name and roles, the administrator among them', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    for (const u of APP_USERS) await users.expectListRow(u);
    await expect(users.userButton(ADMIN_LOGIN_ID)).toContainText('Active');
    await expect(users.userButton(ADMIN_LOGIN_ID)).toContainText('Super Administrator');
  });

  test('the search box finds accounts by login ID or by name', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    await users.search.fill(examCell.loginId.slice(0, 6));
    await expect(users.userButton(examCell.loginId)).toHaveCount(1);
    await expect(users.userButton(coe.loginId)).toHaveCount(0);
    await users.search.fill(coe.name.toUpperCase());
    await expect(users.userButton(coe.loginId)).toHaveCount(1);
    await expect(users.userButton(examCell.loginId)).toHaveCount(0);
    await users.search.fill('no-such-user-e2e');
    await expect(users.userList.getByText('No users match.')).toBeVisible();
    await users.search.fill('');
    for (const u of APP_USERS) await expect(users.userButton(u.loginId)).toHaveCount(1);
  });

  test('the access table follows the roles: the Exam Office Staff role reads master data, and the override adds Result Publication', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    await users.select(examCell.loginId);
    for (const role of SEEDED_ROLES) await expect(users.roleBox(role), role).toBeVisible();

    await expect(users.moduleRow('Subjects').getByRole('cell').nth(1)).toHaveText('None / Read / Full');
    await expect(users.moduleRow('Subjects').getByRole('cell').nth(2)).toHaveText('Exam Office Staff');
    await expect(users.levelGroup('Subjects').getByRole('button', { name: 'Read', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await expect(users.moduleRow('Result Publication').getByRole('cell').nth(1)).toHaveText('Allow / Deny');
    await expect(users.moduleRow('Result Publication').getByRole('cell').nth(2)).toHaveText('no role grants this');
    await users.expectOverride(examCell.overrides[0]!);

    // Menus other than Setup start closed; opening Results shows the role reads the results modules.
    await users.expandMenu('Results');
    await expect(users.levelGroup('Theory Mark Entry (by Dummy No.)').getByRole('button', { name: 'Read', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(users.status).toHaveCount(0);
  });

  test('picking another level makes an override, "reset" removes it, and "Set all" changes a whole menu; Cancel undoes it all', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    await users.select(coe.loginId);

    await users.levelGroup('Holidays').getByRole('button', { name: 'Read', exact: true }).click();
    await expect(users.moduleRow('Holidays')).toContainText('Override');
    await expect(users.overrideLine('Holidays')).toContainText('The role gives full.');
    await expect(users.status).toHaveText('EDITING');
    await users.moduleRow('Holidays').getByRole('button', { name: 'reset', exact: true }).click();
    await expect(users.moduleRow('Holidays')).not.toContainText('Override');
    await expect(users.levelGroup('Holidays').getByRole('button', { name: 'Full', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await users.setAllButton('Setup', 'Deny').click();
    await expect(users.menuToggle('Setup')).toContainText('0 of 16 visible');
    await expect(users.saveButton).toBeEnabled();

    await users.cancelButton.click();
    await users.expectForm(coe);
  });

  test('a new account with a short login ID, no name, a short password and an expiry before its start is refused field by field, and nothing is saved', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    const before = await users.userList.getByRole('button').count();
    await users.startNew();
    await users.loginId.fill(refuse.shortLogin.value);
    await users.password.fill(refuse.shortPassword.value);
    await users.commencesOn.fill(refuse.dates.commencesOn);
    await users.expiresOn.fill(refuse.dates.expiresOn);
    await users.active.uncheck();
    await users.saveButton.click();
    await users.expectRefusal(refuse.shortLogin.message);
    await users.expectRefusal(refuse.name.message);
    await users.expectRefusal(refuse.shortPassword.message);
    await users.expectRefusal(refuse.dates.message);
    await expect(users.loginId).toHaveAttribute('aria-invalid', 'true');
    await expect(users.status).toHaveText('EDITING');

    // A login ID with a space and a "!" is refused for its characters.
    await users.loginId.fill(refuse.badLogin.value);
    await users.name.fill('Refused Account');
    await users.password.fill(users.throwawayPassword());
    await users.expiresOn.fill('');
    await users.saveButton.click();
    await users.expectRefusal(refuse.badLogin.message);

    await users.open();
    await expect(users.userList.getByRole('button')).toHaveCount(before);
    await expect(users.userButton(refuse.badLogin.value)).toHaveCount(0);
  });

  test('a login ID that is already in use is refused', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    const before = await users.userList.getByRole('button').count();
    await users.startNew();
    await users.loginId.fill(coe.loginId);
    await users.name.fill('Duplicate Account');
    await users.password.fill(users.throwawayPassword());
    await users.active.uncheck();
    await users.saveButton.click();
    await users.expectRefusal(refuse.duplicate.message);
    await expect(users.alert.first()).toContainText('The user could not be saved.');
    await users.open();
    await expect(users.userList.getByRole('button')).toHaveCount(before);
    await users.select(coe.loginId);
    await users.expectForm(coe);
  });

  test('login restrictions: a wrong address is flagged, a MAC address is listed as not enforced, and MAC-only restriction is refused', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    await users.select(coe.loginId);
    await expect(users.page.getByText('No addresses listed.')).toBeVisible();

    await users.addressInput.fill(refuse.badAddress.value);
    await users.addAddressButton.click();
    await users.expectRefusal(refuse.badAddress.message);

    await users.addressInput.fill(refuse.macOnly.value);
    await users.addAddressButton.click();
    const mac = users.page.getByRole('listitem').filter({ hasText: refuse.macOnly.shown });
    await expect(mac).toContainText('(not enforced)');
    await expect(users.page.getByRole('alert').filter({ hasText: refuse.badAddress.message })).toHaveCount(0);

    await users.onlyAddresses.check();
    await users.saveButton.click();
    await users.expectRefusal(refuse.macOnly.message);

    // The address can be taken off again before anything is saved.
    await users.page.getByRole('button', { name: `Remove ${refuse.macOnly.shown}`, exact: true }).click();
    await expect(mac).toHaveCount(0);
    await users.cancelButton.click();
    await users.open();
    await users.select(coe.loginId);
    await users.expectForm(coe);
  });

  test('Save and Cancel stay disabled until something changes', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    await users.select(coe.loginId);
    await expect(users.saveButton).toBeDisabled();
    await expect(users.cancelButton).toBeDisabled();
    await users.name.fill('Changed name');
    await expect(users.status).toHaveText('EDITING');
    await expect(users.saveButton).toBeEnabled();
    await users.cancelButton.click();
    await expect(users.name).toHaveValue(coe.name);
    await expect(users.saveButton).toBeDisabled();
  });

  test('choosing another account with unsaved edits asks first: Cancel stays, OK moves on and drops the edit', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    await users.open();
    await users.select(coe.loginId);
    await users.name.fill('Unsaved name');

    const cancelled = onceConfirm(users.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await users.userButton(examCell.loginId).click();
    await cancelled;
    await expect(users.loginId).toHaveValue(coe.loginId);
    await expect(users.name).toHaveValue('Unsaved name');

    const accepted = onceConfirm(users.page, (dialog) => dialog.accept());
    await users.userButton(examCell.loginId).click();
    await accepted;
    await expect(users.loginId).toHaveValue(examCell.loginId);
    await users.select(coe.loginId);
    await users.expectForm(coe);
  });

  test('an account can be edited (name, a second role, an override) and is put back as it was', async ({ sharedPage }) => {
    const users = new UserPrivilegesPage(sharedPage);
    const edited = {
      ...coe,
      name: USER_EDIT.name,
      roles: [...coe.roles, USER_EDIT.addRole],
      overrides: [USER_EDIT.override],
      setupVisible: USER_EDIT.setupVisible,
    };
    try {
      await users.open();
      await users.select(coe.loginId);
      await users.name.fill(edited.name);
      await users.roleBox(USER_EDIT.addRole).check();
      await users.setOverride(USER_EDIT.override);
      await users.save();
      await users.open();
      await users.expectListRow(edited);
      await users.select(coe.loginId);
      await users.expectForm(edited);
    } finally {
      await users.restoreUser(coe);
    }
    await users.expectListRow(coe);
  });
});

/**
 * What a user with Read access sees (SU-16-R5): signed in for real in a second window, on a throw-away student and staff
 * member whose private details are all filled in, so an empty box really means "hidden".
 */
test.describe('User Privileges (SU-16): a user who may only read', () => {
  test('sees a student, but not the parent, contact and identification details, and can change nothing', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-16-R5' }, { type: 'rule', description: 'SU-03-R8' });
    await ensureStudents(sharedPage);
    const admin = new StudentsPage(sharedPage);
    const student = TEMPORARY_STUDENT;
    const details = Object.entries(PRIVATE_STUDENT_DETAILS);
    try {
      await admin.removeIfPresent(student);
      await admin.newStudentButton.click();
      await admin.fillForm(student);
      for (const [key, value] of details) await admin.field(key).fill(value);
      await admin.save();
      // The administrator, with Full access, sees every one of them after a reload.
      await admin.open();
      await admin.show(student.branch);
      await admin.studentButton(student.name).click();
      for (const [key, value] of details) await expect(admin.field(key), key).toHaveValue(value);

      await asReadOnlyUser(sharedPage, async (page) => {
        const students = new StudentsPage(page);
        await students.openToRead();
        await students.show(student.branch);
        const answer = page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/students\/\d+$/.test(r.url()));
        await students.studentButton(student.name).click();
        const sent = (await (await answer).json()) as Record<string, unknown>;

        await expect(students.name).toHaveValue(student.name);
        await expect(students.admissionNo).toHaveValue(student.admissionNo);
        await expect(students.dateOfBirth).toHaveValue(student.dateOfBirth);
        await expect(page.getByText('These details are only shown to users with Full access to Students.')).toHaveCount(2);
        for (const [key] of details) {
          await expect(students.field(key), `${key} on the form`).toHaveValue('');
          // Hidden for real: the server does not send it, so it is not in the browser either.
          expect(sent[key], `${key} as the server sends it`).toBe('');
        }

        await expect(students.name).toBeDisabled();
        await expect(students.phone).toBeDisabled();
        for (const button of [students.newStudentButton, students.saveButton, students.cancelButton, students.deleteButton, students.uploadPhotoButton]) {
          await expect(button).toHaveCount(0);
        }
        // The import, the exports (they hold the private details) and the register numbers are all in this menu.
        await expect(students.moreActions).toHaveCount(0);
      });
    } finally {
      await admin.removeIfPresent(student);
    }
  });

  test('sees a staff member, but not the contact and bank details, and can change nothing', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-16-R5' }, { type: 'rule', description: 'SU-07-R7' });
    await ensureStaff(sharedPage);
    const admin = new StaffPage(sharedPage);
    const member = TEMPORARY_STAFF;
    try {
      await admin.removeIfPresent(member);
      await admin.ensureStaff(member);
      for (const key of PRIVATE_STAFF_FIELDS) await expect(admin.field(key), key).toHaveValue(member[key]);

      await asReadOnlyUser(sharedPage, async (page) => {
        const staff = new StaffPage(page);
        await staff.openToRead();
        await staff.find(member.code);
        const answer = page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/staff\/\d+$/.test(r.url()));
        await staff.select(member.name);
        const sent = (await (await answer).json()) as Record<string, unknown>;

        await expect(staff.field('code')).toHaveValue(member.code);
        await expect(staff.field('designation')).toHaveValue(member.designation);
        await expect(page.getByText('These details are only shown to users with Full access to Staff.')).toHaveCount(2);
        for (const key of PRIVATE_STAFF_FIELDS) {
          await expect(staff.field(key), `${key} on the form`).toHaveValue('');
          expect(sent[key], `${key} as the server sends it`).toBe('');
        }

        await expect(staff.field('name')).toBeDisabled();
        await expect(staff.field('bankAccountNumber')).toBeDisabled();
        for (const button of [staff.newButton, staff.saveButton, staff.cancelButton, staff.deleteButton, staff.moreActions]) await expect(button).toHaveCount(0);
      });
    } finally {
      await admin.removeIfPresent(member);
    }
  });
});

/**
 * What an override does for the person themselves (SU-16-R2, R3): signed in for real in the second window, whose role reads
 * most of Setup but none of its settings.
 */
test.describe('User Privileges (SU-16): a user without access to a module', () => {
  /** The module's address says "No access" and names it, with nothing of the screen itself. */
  async function expectNoAccess(page: Page, path: string, module: string): Promise<void> {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: NO_ACCESS.title, exact: true })).toBeVisible();
    await expect(page.getByText(NO_ACCESS.message(module))).toBeVisible();
    await expect(page.getByRole('complementary')).toHaveCount(0);
  }

  test('a module denied to a user is not in the menu, says "No access" at its address, and the server refuses its data', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-16-R2 (DRAFT)' });
    await asReadOnlyUser(
      sharedPage,
      async (page) => {
        const menu = await new DashboardPage(page).header.modulesOf('Setup');
        expect(menu).toEqual(expect.arrayContaining(['Programmes & Branches', 'Subjects', 'Staff', 'Holidays']));
        // Two modules the override takes away, and the settings the role never gave.
        for (const module of [...DENIED_MODULES.map((o) => o.module), 'Exam Settings', 'Result Publication', 'User Privileges']) expect(menu, module).not.toContain(module);

        await expectNoAccess(page, '/setup/students', 'Students');
        await expectNoAccess(page, '/setup/exam-halls', 'Exam Halls');
        await expectNoAccess(page, '/setup/user-privileges', 'User Privileges');

        expect(await serverAnswer(page, 'GET', '/api/staff/screen'), 'Staff, which the role reads').toBe(200);
        for (const path of ['/api/students/screen', '/api/exam-halls', '/api/users/screen']) expect(await serverAnswer(page, 'GET', path), path).toBe(403);
      },
      DENIED_MODULES,
    );
  });

  test('an override past its date no longer counts: the module it took away is back, and the one it gave is gone', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-16-R3 (DRAFT)' });
    await asReadOnlyUser(
      sharedPage,
      async (page) => {
        const menu = await new DashboardPage(page).header.modulesOf('Setup');
        expect(menu).toContain('Staff');
        expect(menu).not.toContain('Result Publication');
        await new StaffPage(page).openToRead();
        await expectNoAccess(page, '/setup/result-publication', 'Result Publication');
        expect(await serverAnswer(page, 'GET', '/api/result-publications')).toBe(403);
      },
      ENDED_OVERRIDES,
    );
  });
});
