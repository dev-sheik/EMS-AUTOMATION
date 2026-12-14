import path from 'path';
import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { BOARDS, DEPARTMENTS, IMPORTED_STAFF, STAFF, StaffData, TEMPORARY_STAFF as temporary, staffByCode } from '../../test-data';
import { ensureSubjects } from '../../utils/ensure/ensureSubjects';
import { readAllCellText, writeStaffImport } from '../../utils/excel';

const [first] = STAFF as readonly [StaffData, ...StaffData[]];
const internal = STAFF.filter((s) => s.category === 'Internal');
const external = STAFF.filter((s) => s.category === 'External');

test.describe(`Staff (SU-07), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Staff are given subjects to handle, so the batch-2022 subjects (and their branches) must exist first.
    await ensureSubjects(sharedPage);
  });

  for (const s of STAFF) {
    test(`${s.code} ${s.name} (${s.category}) has the right details (added, or verified when already there)`, async ({ staffPage: staff }, testInfo) => {
      const result = await staff.ensureStaff(s);
      testInfo.annotations.push({ type: 'ensure', description: `${s.code} ${s.name}: ${result}` });
      await staff.expectForm(s);
    });
  }
});
