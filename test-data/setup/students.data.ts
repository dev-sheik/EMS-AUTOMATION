import { BATCH2022, BRANCH_CODE, BranchCode } from './programmes-branches.data';
import { INSTITUTION_CODE } from './institution.data';

export interface StudentData {
  branch: BranchCode;
  admissionNo: string;
  name: string;
  initial: string;
  gender: 'Male' | 'Female';
  /** yyyy-mm-dd */
  dateOfBirth: string;
  admissionDate: string;
  rollNo: string;
  section: string;
  guardianName: string;
  guardianRelation: string;
  phone: string;
  email: string;
}

/** The last two digits of the batch year, e.g. "22": admission numbers start with them. */
const BATCH_YY = String(BATCH2022.year).slice(-2);

/** A student's admission number from branch and serial, e.g. ('CSE', 3) -> "22CSE003" for batch 2022. */
export const admissionNoOf = (branch: BranchCode, n: number): string => `${BATCH_YY}${branch}${String(n).padStart(3, '0')}`;

const student = (branch: BranchCode, n: number, name: string, initial: string, gender: 'Male' | 'Female', dateOfBirth: string, guardianName: string): StudentData => ({
  branch,
  admissionNo: admissionNoOf(branch, n),
  name,
  initial,
  gender,
  dateOfBirth,
  admissionDate: `${BATCH2022.year}-08-01`,
  rollNo: String(n).padStart(3, '0'),
  section: 'A',
  guardianName,
  guardianRelation: 'Father',
  phone: `98400${branch === 'CSE' ? '1' : '2'}${String(n).padStart(4, '0')}`,
  email: `${name.toLowerCase().replace(/ /g, '.')}@example.com`,
});

/** Entered out of alphabetical order on purpose, so numbering by name is a real check. */
export const STUDENTS: readonly StudentData[] = [
  student('CSE', 1, 'Karthik Raja', 'S', 'Male', '2004-03-14', 'Sundaram'),
  student('CSE', 2, 'Anitha Devi', 'R', 'Female', '2004-07-22', 'Ramesh'),
  student('CSE', 3, 'Bharath Kumar', 'M', 'Male', '2004-01-09', 'Murugan'),
  student('CSE', 4, 'Divya Lakshmi', 'P', 'Female', '2004-11-30', 'Palani'),
  student('CSE', 5, 'Arun Prasad', 'K', 'Male', '2004-05-18', 'Kannan'),
  student('CSE', 6, 'Meena Kumari', 'S', 'Female', '2004-09-03', 'Selvam'),
  student('ECE', 1, 'Suresh Babu', 'V', 'Male', '2004-02-11', 'Velu'),
  student('ECE', 2, 'Priya Dharshini', 'A', 'Female', '2004-06-25', 'Arumugam'),
  student('ECE', 3, 'Naveen Kumar', 'T', 'Male', '2004-12-05', 'Thangaraj'),
  student('ECE', 4, 'Gayathri Devi', 'L', 'Female', '2004-08-19', 'Loganathan'),
];

export const studentsOf = (branch: BranchCode): StudentData[] => STUDENTS.filter((s) => s.branch === branch);

/** Register numbers are given in name order, so this is the number each student should end up with. */
export function expectedRegisterNo(s: StudentData): string {
  const ordered = [...studentsOf(s.branch)].sort((a, b) => a.name.localeCompare(b.name) || a.admissionNo.localeCompare(b.admissionNo));
  const serial = String(ordered.findIndex((x) => x.admissionNo === s.admissionNo) + 1).padStart(3, '0');
  return `${INSTITUTION_CODE}${String(BATCH2022.year).slice(2)}${BRANCH_CODE[s.branch]}${serial}`;
}
