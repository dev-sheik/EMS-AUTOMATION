import { test, expect } from '../../fixtures/auth.fixture';
import { EMAIL_PASSWORD, INSTITUTION_SETTINGS, PASSWORD_MASK, SAMPLE_RATE, SIGNATURES } from '../../test-data';
import { BATCH_YEAR } from '../../config';
import { onceConfirm } from '../../utils/confirm';
import { brokenPicture, plainPicture, textFile } from '../../utils/picture';

const DETAILS = 'Institution details';
const ATTENDANCE = 'Attendance calendar';
/** A value of the data set's attendance calendar, as text. */
const attendanceValue = (label: string): string => String(INSTITUTION_SETTINGS.find((g) => g.group === ATTENDANCE)!.values[label]);
const LOGO_LEFT = { key: 'institution.logoLeft', label: 'Institution logo (left side)' };
const LOGO_RIGHT = { key: 'institution.logoRight', label: 'Institution logo (right side)' };

test.describe(`Institution Settings (SU-12), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test('the five settings groups are listed', async ({ institutionSettingsPage: settings }) => {
    await settings.open();
    for (const group of [DETAILS, ATTENDANCE, 'Question paper and valuation fees', 'Remuneration rates', 'Module switches']) {
      await expect(settings.groupButton(group)).toBeVisible();
    }
    await expect(settings.groupButton(DETAILS)).toHaveAttribute('aria-current', 'true');
  });

  for (const data of INSTITUTION_SETTINGS) {
    test(`${data.group} hold the right values (saved, or verified when already there)`, async ({ institutionSettingsPage: settings }, testInfo) => {
      const result = await settings.ensureGroup(data);
      testInfo.annotations.push({ type: 'ensure', description: `${data.group}: ${result}` });
      await settings.expectValues(data.values);
    });
  }

  test('the email password is saved, and only dots are shown afterwards', async ({ institutionSettingsPage: settings }, testInfo) => {
    await settings.openFresh(DETAILS);
    const password = settings.field('Email password');
    let result = 'verified';
    if ((await password.inputValue()) !== PASSWORD_MASK) {
      await password.fill(EMAIL_PASSWORD);
      await settings.save();
      result = 'created';
    }
    testInfo.annotations.push({ type: 'ensure', description: `Email password: ${result}` });

    await settings.openFresh(DETAILS);
    await expect(settings.field('Email password')).toHaveValue(PASSWORD_MASK);
    await expect(settings.field('Email password')).toHaveAttribute('type', 'password');
    await settings.page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(settings.field('Email password')).toHaveAttribute('type', 'text');
    await expect(settings.field('Email password')).not.toHaveValue(EMAIL_PASSWORD);
  });

  test('both institution logos are on the form (uploaded, or verified when already there)', async ({ institutionSettingsPage: settings }, testInfo) => {
    for (const logo of [LOGO_LEFT, LOGO_RIGHT]) {
      const result = await settings.ensureLogo(logo.key, logo.label);
      testInfo.annotations.push({ type: 'ensure', description: `${logo.label}: ${result}` });
      await expect(settings.logoPicture(logo.label)).toBeVisible();
    }
  });

  test('a file that is not really a picture is refused as a logo', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(DETAILS);
    await settings.uploadLogo(LOGO_LEFT.key, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not a picture') });
    await expect(settings.alert.first()).toContainText('could not be opened');
    await expect(settings.saveButton).toBeDisabled();
  });

  test("the Controller's and the Principal's signatures can be uploaded, changed and removed, and each change is kept", async ({ institutionSettingsPage: settings }) => {
    const before = await settings.readSignatures();
    try {
      for (const [i, s] of Object.values(SIGNATURES).entries()) {
        await settings.openFresh(DETAILS);
        await settings.uploadSignature(s, plainPicture('signature.png', 300, 100, [20 + i * 60, 20, 120]));
        const first = await settings.signaturePicture(s);
        await settings.save();
        await settings.openFresh(DETAILS);
        expect(await settings.signaturePicture(s), `${s.label} after a reload`).toBe(first);

        await settings.uploadSignature(s, plainPicture('new-signature.png', 300, 100, [20 + i * 60, 160, 20]));
        const second = await settings.signaturePicture(s);
        await settings.save();
        await settings.openFresh(DETAILS);
        expect(await settings.signaturePicture(s), `the changed ${s.label} after a reload`).toBe(second);

        // Cancel brings a removed signature back; Remove and Save takes it away.
        await settings.removeSignatureButton(s).click();
        await expect(settings.logoPicture(s.label)).toHaveCount(0);
        await settings.cancelButton.click();
        expect(await settings.signaturePicture(s)).toBe(second);
        await settings.removeSignatureButton(s).click();
        await settings.save();
        await settings.openFresh(DETAILS);
        await expect(settings.logoPicture(s.label)).toHaveCount(0);
      }
    } finally {
      await settings.restoreSignatures(before);
    }
  });

  test('a file that is not a picture, or a damaged picture, is refused as a signature', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(DETAILS);
    const { controller } = SIGNATURES;
    const before = await settings.signaturePicture(controller);
    await settings.uploadLogo(controller.key, textFile('signature.txt'));
    await settings.expectRefusal('"signature.txt" is not supported (text/plain). Only PNG, JPEG and WebP pictures can be uploaded.');
    await settings.uploadLogo(controller.key, brokenPicture('signature.png'));
    await settings.expectRefusal('"signature.png" could not be opened.');
    expect(await settings.signaturePicture(controller)).toBe(before);
    await expect(settings.saveButton).toBeDisabled();
  });

  test('a remuneration rate is saved (or verified when already there)', async ({ institutionSettingsPage: settings }, testInfo) => {
    const result = await settings.ensureRate(SAMPLE_RATE);
    testInfo.annotations.push({ type: 'ensure', description: `Remuneration rate: ${result}` });
    await expect(settings.groupButton('Remuneration rates')).toHaveAttribute('aria-current', 'true');
    expect(await settings.rateValue(settings.rateInputs.first())).toBe(SAMPLE_RATE);
  });

  test('Save and Cancel stay disabled until something is changed, and Cancel puts the value back', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(DETAILS);
    await expect(settings.saveButton).toBeDisabled();
    await expect(settings.cancelButton).toBeDisabled();

    const original = await settings.read('Location');
    await settings.field('Location').fill('Somewhere else');
    await expect(settings.status).toHaveText('EDITING');
    await expect(settings.saveButton).toBeEnabled();

    await settings.cancelButton.click();
    await expect(settings.field('Location')).toHaveValue(String(original));
    await expect(settings.saveButton).toBeDisabled();
  });

  test('the institution code takes only 4 digits', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(DETAILS);
    await settings.institutionCode.fill('');
    await settings.institutionCode.pressSequentially('ab12cd345');
    await expect(settings.institutionCode).toHaveValue('1234');
    await settings.cancelButton.click();
    await expect(settings.institutionCode).toHaveValue(String(INSTITUTION_SETTINGS[0]!.values['Institution code']));
  });

  test('a short pincode and a short name with symbols are refused, and nothing is saved', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(DETAILS);
    const pincode = await settings.read('Pincode');
    await settings.field('Pincode').fill('12345');
    await settings.field('Short name of the institution').fill('TI-ET');
    await settings.saveButton.click();
    await settings.expectRefusal('Enter exactly 6 digits');
    await settings.expectRefusal('Use letters and digits only, up to 12');

    await settings.openFresh(DETAILS);
    expect(await settings.read('Pincode')).toBe(pincode);
    expect(await settings.read('Short name of the institution')).toBe('TIET');
  });

  test('an attendance end date before the start date is refused', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(ATTENDANCE);
    // Before the calendar's start (From) in the data set, whatever the batch year.
    const saved = attendanceValue('To');
    await settings.field('To').fill(`${saved.slice(0, 4)}-06-01`);
    await settings.saveButton.click();
    await settings.expectRefusal('The end date must not be before the start date');

    await settings.openFresh(ATTENDANCE);
    expect(await settings.read('To')).toBe(saved);
  });

  test('changing group with unsaved edits asks first: Cancel stays, OK discards', async ({ institutionSettingsPage: settings }) => {
    await settings.openFresh(DETAILS);
    await settings.field('Location').fill('Unsaved place');

    const cancelled = onceConfirm(settings.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await settings.groupButton(ATTENDANCE).click();
    await cancelled;
    await expect(settings.groupButton(DETAILS)).toHaveAttribute('aria-current', 'true');
    await expect(settings.field('Location')).toHaveValue('Unsaved place');

    const accepted = onceConfirm(settings.page, (dialog) => dialog.accept());
    await settings.groupButton(ATTENDANCE).click();
    await accepted;
    await expect(settings.groupButton(ATTENDANCE)).toHaveAttribute('aria-current', 'true');

    await settings.openGroup(DETAILS);
    await expect(settings.field('Location')).toHaveValue('Coimbatore');
  });

  test('a module switch can be turned off and on again, and the change is kept', async ({ institutionSettingsPage: settings }) => {
    const name = 'Student login';
    await settings.openFresh('Module switches');
    try {
      await settings.field(name).click();
      await expect(settings.field(name)).toHaveAttribute('aria-checked', 'false');
      await settings.save();
      await settings.openFresh('Module switches');
      await expect(settings.field(name)).toHaveAttribute('aria-checked', 'false');
    } finally {
      await settings.openFresh('Module switches');
      await settings.set(name, true);
      if (await settings.saveButton.isEnabled()) await settings.save();
    }
    await settings.openFresh('Module switches');
    await expect(settings.field(name)).toHaveAttribute('aria-checked', 'true');
  });
});

