import { BATCH_YEAR } from '../../config';

export type StaffCategoryLabel = 'Internal' | 'External';
export type StaffStatusLabel = 'Active' | 'Relieved' | 'Retired';

export interface HandledSubjectData {
  /** Subject code as saved by the Subjects module. */
  code: string;
  /** Course (branch) name, to pick it in the "Add subjects" panel. */
  course: string;
  /** "All" or a section letter. */
  section: string;
}

export interface StaffData {
  category: StaffCategoryLabel;
  name: string;
  code: string;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  dateOfRetirement: string;
  qualification: string;
  designation: string;
  yearsOfExperience: number;
  /** Internal staff belong to a department; external staff to a board. */
  department?: string;
  board?: string;
  institution: string;
  location: string;
  fare: number;
  distanceKm: number;
  collegeAddress: string;
  collegePin: string;
  collegePhone: string;
  collegeEmail: string;
  residentialAddress: string;
  residentialPin: string;
  residentialPhone: string;
  residentialEmail: string;
  preferredContact: 'College' | 'Residential';
  /** Ticked boxes of the examination preferences table, for example "Valuation UG". */
  preferences: readonly string[];
  bankAccountNumber: string;
  bankAccountName: string;
  bankName: string;
  bankBranch: string;
  ifscCode: string;
  loginId: string;
  status: StaffStatusLabel;
  internalMarkEntry: 'Strict mode' | 'Legacy mode';
  attendanceEntry: 'Strict mode' | 'Legacy mode';
  handling: readonly HandledSubjectData[];
}

const CSE = 'Computer Science and Engineering';
const ECE = 'Electronics and Communication Engineering';

export const DEPARTMENTS = [CSE, ECE] as const;
export const BOARDS = ['Board of Studies, Anna University'] as const;

const staff = (n: number, s: Partial<StaffData> & Pick<StaffData, 'name' | 'code' | 'gender' | 'loginId'>): StaffData => ({
  category: 'Internal',
  dateOfBirth: '1980-05-10',
  dateOfRetirement: '2040-05-31',
  qualification: 'M.E., Ph.D.',
  designation: 'Assistant Professor',
  yearsOfExperience: 10,
  institution: 'Test Institute of Engineering and Technology',
  location: 'Coimbatore',
  fare: 0,
  distanceKm: 0,
  collegeAddress: '12, College Road, Test Nagar, Coimbatore',
  collegePin: '641001',
  collegePhone: `042224001${String(n).padStart(2, '0')}`,
  collegeEmail: `${s.loginId}@tiet.example.com`,
  residentialAddress: `${n}, Gandhi Street, Coimbatore`,
  residentialPin: '641002',
  residentialPhone: `98430000${String(n).padStart(2, '0')}`,
  residentialEmail: `${s.loginId}.home@example.com`,
  preferredContact: 'College',
  preferences: ['Valuation UG'],
  bankAccountNumber: `3010200000${String(n).padStart(2, '0')}`,
  bankAccountName: s.name,
  bankName: 'State Bank of India',
  bankBranch: 'Coimbatore Main',
  ifscCode: 'SBIN0000001',
  status: 'Active',
  internalMarkEntry: 'Strict mode',
  attendanceEntry: 'Strict mode',
  handling: [],
  ...s,
});

/** Staff who handle the batch-2022 subjects (semester 7 and 8), plus an external examiner and a retired member. */
export const STAFF: readonly StaffData[] = [
  staff(1, {
    name: 'Dr. A. Ramesh Kumar', code: 'STF001', gender: 'Male', loginId: 'aramesh', department: CSE, designation: 'Professor', yearsOfExperience: 18,
    preferences: ['Valuation UG', 'Valuation PG', 'Q.P. setting UG', 'Viva UG'], preferredContact: 'Residential',
    handling: [
      { code: 'CS7001', course: CSE, section: 'All' },
      { code: 'CS7002', course: CSE, section: 'A' },
    ],
  }),
  staff(2, {
    name: 'Mrs. S. Kavitha', code: 'STF002', gender: 'Female', loginId: 'skavitha', department: CSE, dateOfBirth: '1986-09-21', yearsOfExperience: 12,
    preferences: ['Practical UG', 'Valuation UG'], internalMarkEntry: 'Legacy mode',
    handling: [{ code: 'CS7004', course: CSE, section: 'All' }],
  }),
  staff(3, {
    name: 'Dr. P. Murugesan', code: 'STF003', gender: 'Male', loginId: 'pmurugesan', department: ECE, designation: 'Associate Professor', yearsOfExperience: 15,
    preferences: ['Valuation UG', 'Q.P. setting UG', 'Q.P. setting PG'], attendanceEntry: 'Legacy mode',
    handling: [
      { code: 'EC7001', course: ECE, section: 'All' },
      { code: 'EC7002', course: ECE, section: 'All' },
    ],
  }),
  staff(4, {
    name: 'Mr. T. Venkatesh', code: 'STF004', gender: 'Male', loginId: 'tvenkatesh', department: ECE, dateOfBirth: '1990-01-30', yearsOfExperience: 7,
    preferences: ['Practical UG', 'Practical PG'],
    handling: [{ code: 'EC7003', course: ECE, section: 'All' }],
  }),
  staff(5, {
    name: 'Dr. N. Lakshmi', code: 'EXT001', gender: 'Female', loginId: 'nlakshmi', category: 'External', board: BOARDS[0], designation: 'Professor and Head',
    institution: 'Government College of Technology', location: 'Salem', fare: 750, distanceKm: 160, yearsOfExperience: 22,
    preferences: ['Valuation UG', 'Valuation PG', 'Viva UG', 'Viva PG'], preferredContact: 'Residential',
  }),
  staff(6, {
    name: 'Mr. K. Selvaraj', code: 'STF005', gender: 'Male', loginId: 'kselvaraj', department: ECE, dateOfBirth: '1962-03-02', dateOfRetirement: '2022-03-31',
    designation: 'Professor', yearsOfExperience: 35, status: 'Retired', preferences: [],
  }),
];

export const staffByCode = (code: string): StaffData => {
  const found = STAFF.find((s) => s.code === code);
  if (!found) throw new Error(`No staff with code ${code} in the data set`);
  return found;
};

/** The academic year whose subjects staff are given to handle. */
export const HANDLING_YEAR = BATCH_YEAR;

/** A throw-away staff member for the add, edit and delete test. */
export const TEMPORARY_STAFF: StaffData = staff(90, {
  name: 'Temporary Staff', code: 'TMPSTF1', gender: 'Female', loginId: 'tmpstaff', department: CSE, preferences: [],
});

/** The details of a staff member that only users with Full access to Staff may see (SU-07-R7), by the form's field name. */
export const PRIVATE_STAFF_FIELDS = [
  'collegeAddress', 'collegePin', 'collegePhone', 'collegeEmail', 'residentialAddress', 'residentialPin', 'residentialPhone', 'residentialEmail',
  'bankAccountNumber', 'bankAccountName', 'bankName', 'bankBranch', 'ifscCode',
] as const satisfies readonly (keyof StaffData)[];

/** Two staff loaded through the Excel import (and removed again afterwards). */
export const IMPORTED_STAFF: readonly Pick<StaffData, 'name' | 'code' | 'category' | 'gender' | 'department' | 'loginId'>[] = [
  { name: 'Import Staff One', code: 'TMPIMP1', category: 'Internal', gender: 'Male', department: CSE, loginId: 'tmpimp1' },
  { name: 'Import Staff Two', code: 'TMPIMP2', category: 'Internal', gender: 'Female', department: ECE, loginId: 'tmpimp2' },
];
