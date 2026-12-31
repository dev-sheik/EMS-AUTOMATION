import { BATCH_YEAR } from '../../config';

/**
 * User Privileges (SU-16): sign-in accounts, their roles, and per-module overrides of what the roles give.
 *
 * Users cannot be deleted from the screen, so the data set keeps to two accounts for batch 2022's exam office, and
 * neither can sign in: one is inactive, the other expired at the end of the batch's first semester. Their password is
 * a random one made when the account is created and never kept, so no usable password is ever stored in this repo.
 * A third account is made only by the tests of what a Read-only user sees (READ_ONLY_USER); it is inactive between them.
 * The administrator's own account is never edited.
 */

export type LevelLabel = 'None' | 'Read' | 'Full' | 'Deny' | 'Allow';

export interface OverrideData {
  /** The module as the access table names it. */
  module: string;
  level: LevelLabel;
  /** yyyy-mm-dd, or empty for no expiry */
  until: string;
  reason: string;
  /** What the role-only level is, as the override line says it ("no access", "read", "full"). */
  roleGives: 'no access' | 'read' | 'full';
}

export interface UserData {
  loginId: string;
  name: string;
  active: boolean;
  /** yyyy-mm-dd, or empty */
  commencesOn: string;
  expiresOn: string;
  mustChangePassword: boolean;
  roles: readonly string[];
  overrides: readonly OverrideData[];
  /** The status the list shows. */
  status: 'Active' | 'Inactive' | 'Expired' | 'Not started';
  /** "N of M visible" on the Setup line of the access table. */
  setupVisible: string;
}

/** The roles the app seeds, in the order the Roles section lists them. */
export const SEEDED_ROLES = ['Super Administrator', 'Controller of Examinations', 'Exam Office Staff', 'Faculty'] as const;

export const ADMIN_LOGIN_ID = 'admin';

export const APP_USERS: readonly UserData[] = [
  {
    loginId: `coe.${BATCH_YEAR}`,
    name: `Controller of Examinations ${BATCH_YEAR}`,
    active: false,
    commencesOn: `${BATCH_YEAR}-06-01`,
    expiresOn: '',
    mustChangePassword: false,
    roles: ['Controller of Examinations'],
    overrides: [],
    status: 'Inactive',
    // The role gives every Setup module except User Privileges.
    setupVisible: '15 of 16 visible',
  },
  {
    loginId: `examcell.${BATCH_YEAR}`,
    name: `Exam Cell Assistant ${BATCH_YEAR}`,
    active: true,
    commencesOn: `${BATCH_YEAR}-06-01`,
    expiresOn: `${BATCH_YEAR}-12-31`,
    mustChangePassword: false,
    roles: ['Exam Office Staff'],
    overrides: [{ module: 'Result Publication', level: 'Allow', until: `${BATCH_YEAR}-12-31`, reason: 'Publishes the semester 1 results', roleGives: 'no access' }],
    status: 'Expired',
    // The role reads SU-01 to SU-11 (10 modules); the override adds Result Publication.
    setupVisible: '11 of 16 visible',
  },
];

/**
 * The account that signs in, in a second window, to see what a user with Read access sees (owner, 2026-12-30). Its role reads
 * Students and Staff. It gets a new random password for each use and is made inactive again afterwards: these are its values
 * in between (see utils/readOnlyUser.ts).
 */
export const READ_ONLY_USER: UserData = {
  loginId: `viewer.${BATCH_YEAR}`,
  name: `Read-only Viewer ${BATCH_YEAR}`,
  active: false,
  commencesOn: `${BATCH_YEAR}-06-01`,
  expiresOn: '',
  mustChangePassword: false,
  roles: ['Exam Office Staff'],
  overrides: [],
  status: 'Inactive',
  setupVisible: '10 of 16 visible',
};

/** Denies the Read-only user two modules the role reads (SU-16-R2), for one visit. */
export const DENIED_MODULES: readonly OverrideData[] = [
  { module: 'Students', level: 'None', until: '', reason: 'Automation check of a denied module', roleGives: 'read' },
  { module: 'Exam Halls', level: 'None', until: '', reason: 'Automation check of a denied module', roleGives: 'read' },
];

/** Overrides that ended long ago: one took a module away, one gave a module. The role alone counts again (SU-16-R3). */
export const ENDED_OVERRIDES: readonly OverrideData[] = [
  { module: 'Staff', level: 'None', until: `${BATCH_YEAR}-12-31`, reason: 'Automation check of an ended override', roleGives: 'read' },
  { module: 'Result Publication', level: 'Allow', until: `${BATCH_YEAR}-12-31`, reason: 'Automation check of an ended override', roleGives: 'no access' },
];

/** Someone who enters practical marks but has no right to unlock an uploaded sheet (RS-07-R1). */
export const PRACTICAL_CLERK: readonly OverrideData[] = [
  { module: 'Practical Mark Entry (by Register No.)', level: 'Full', until: '', reason: 'Automation check of the unlock right', roleGives: 'read' },
];

/** What the app says at the address of a module the user has no access to. */
export const NO_ACCESS = { title: 'No access', message: (module: string) => `You do not have access to ${module}. Ask an administrator if you need it.` } as const;

/** The edit made (and then undone) on the first account. */
export const USER_EDIT = {
  name: `Controller of Examinations ${BATCH_YEAR} (edited)`,
  addRole: 'Exam Office Staff',
  override: { module: 'Exam Settings', level: 'Deny', until: `${BATCH_YEAR + 1}-05-31`, reason: 'Settings frozen during semester 1', roleGives: 'full' } satisfies OverrideData,
  // Both roles together give 15 Setup modules; the override takes Exam Settings away.
  setupVisible: '14 of 16 visible',
} as const;

/** Values the form refuses, with the app's messages. */
export const USER_REFUSALS = {
  shortLogin: { value: 'ab', message: 'Login ID needs at least 3 characters' },
  badLogin: { value: 'bad id!', message: 'Use letters, numbers, dots, dashes and underscores only' },
  name: { message: 'Name is required' },
  shortPassword: { value: 'short', message: 'Password needs at least 8 characters' },
  dates: { commencesOn: '2023-01-10', expiresOn: '2023-01-01', message: 'Expiry must not be before the start date' },
  duplicate: { message: 'That login ID is already in use.' },
  badAddress: { value: 'not-an-address', message: 'Enter an IP address, a subnet such as 192.168.10.0/24, or a MAC address.' },
  macOnly: { value: '00-1A-2B-3C-4D-5E', shown: '00:1a:2b:3c:4d:5e', message: 'Add at least one IP address or subnet, or allow sign-in from any address' },
} as const;
