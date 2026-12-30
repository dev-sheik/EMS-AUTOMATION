import { BATCH_YEAR } from '../../config';

/** The 4-digit code every register number starts with (Institution Settings). */
export const INSTITUTION_CODE = '7312';

/** A value as it is typed or chosen on the form. Selects use the label shown, switches use true/false. */
export type SettingValue = string | number | boolean;

export interface SettingsGroupData {
  /** The group's name in the list on the left. */
  group: string;
  /** Field label on the form, to the value it should hold. */
  values: Record<string, SettingValue>;
}

/** Institution details, configuration and the admission month all save together as one group. */
const details: SettingsGroupData = {
  group: 'Institution details',
  values: {
    'Name of the institution': 'Test Institute of Engineering and Technology',
    'Institution code': INSTITUTION_CODE,
    'Short name of the institution': 'TIET',
    Affiliation: 'Anna University, Chennai',
    Approval: 'Approved by AICTE, New Delhi',
    Accreditation: 'NAAC A',
    Address: '12, College Road, Test Nagar',
    Location: 'Coimbatore',
    State: 'Tamil Nadu',
    Pincode: '641001',
    'Phone number': '0422-2400100',
    'Alternate phone number': '0422-2400101',
    'Fax number': '0422-2400102',
    Website: 'https://tiet.example.com',
    'Email address': 'coe@tiet.example.com',
    'Year of establishment': 2001,
    'Registration number': 'REG/2001/0042',
    'Registration date': '2001-06-15',
    Enrolment: 'Co-education',
    'Category of institution': 'Engineering',
    'Map student photo using': 'Register number',
    'Admission starting month (1 to 12)': 8,
    'Name of the Principal': 'Dr. R. Subramanian',
    'Name of the Controller of Examinations': 'Dr. K. Meenakshi',
    'Left logo width (px)': 90,
    'Left logo height (px)': 90,
    'Right logo width (px)': 70,
    'Right logo height (px)': 70,
    "Use the Principal's signature in mark statement printing": true,
    "Use the Controller's signature in mark statement printing": true,
  },
};

/** The calendar year of the attendance calendar: four years after the batch started (2026 for batch 2022). */
const FINAL_YEAR = BATCH_YEAR + 4;

/** The odd semester the batch sits its final exams in. */
const attendance: SettingsGroupData = {
  group: 'Attendance calendar',
  values: {
    'Academic year': FINAL_YEAR,
    Semester: 'Odd',
    From: `${FINAL_YEAR}-07-01`,
    To: `${FINAL_YEAR}-11-30`,
    'Attendance date': `${FINAL_YEAR}-09-15`,
    'Day order': 'II',
    'Working days per week': 6,
    'Hours per day': 7,
    'Days allowed for entering attendance': 3,
  },
};

const fees: SettingsGroupData = {
  group: 'Question paper and valuation fees',
  values: {
    'Question paper setting fee, UG': 500,
    'Question paper setting fee, PG': 700,
    'Question paper setting postal charges': 60,
    'Scheme of valuation, per set': 400,
    'Question paper translation fee': 300,
    'UG theory valuation fee, per script': 20,
    'PG theory valuation fee, per script': 25,
    'Minimum UG valuation fee, per day': 800,
    'Minimum PG valuation fee, per day': 900,
  },
};

const switches: SettingsGroupData = {
  group: 'Module switches',
  values: {
    'Attendance module': true,
    'Internal marks module': true,
    'Question bank module': true,
    'External marks module': true,
    'Student login': true,
    'Quick result link': true,
  },
};

export const INSTITUTION_SETTINGS: readonly SettingsGroupData[] = [details, attendance, fees, switches];

/** Value for the first editable cell of the Remuneration rates table. */
export const SAMPLE_RATE = 250;

/** The email password is never shown again after saving; the form shows this mask instead. */
export const EMAIL_PASSWORD = 'Mail-Pass-2022!';
export const PASSWORD_MASK = '••••••••';

/** The two signatures: the setting's key (the id of its file box), its label, its print switch, and the title under it on the grade sheet. */
export const SIGNATURES = {
  principal: {
    key: 'institution.principalSignature',
    label: "Principal's signature",
    printSwitch: "Use the Principal's signature in mark statement printing",
    title: 'Principal',
  },
  controller: {
    key: 'institution.coeSignature',
    label: "Controller of Examinations' signature",
    printSwitch: "Use the Controller's signature in mark statement printing",
    title: 'Controller of Examinations',
  },
} as const;
export type SignatureData = (typeof SIGNATURES)[keyof typeof SIGNATURES];

/** A 1x1 transparent PNG, used for the logo upload. */
export const LOGO_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
