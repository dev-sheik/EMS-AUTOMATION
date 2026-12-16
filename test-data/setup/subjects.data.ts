import { BranchCode } from './programmes-branches.data';

export interface SubjectData {
  branch: BranchCode;
  semester: number;
  serial: number;
  code: string;
  name: string;
  type: 'Common' | 'Optional';
  /** Category label as shown on the form. */
  category: 'Theory' | 'Practical' | 'Project / viva voce';
  internalMax: number;
  internalMin: number;
  externalMax: number;
  externalMin: number;
  totalMax: number;
  totalMin: number;
  lecture: number;
  tutorial: number;
  practical: number;
  credits: number;
  /** Exam fee and arrear fee are required on the Subjects form and in the import. */
  examFee: number;
  arrearFee: number;
}

const theory = { category: 'Theory', internalMax: 40, internalMin: 20, externalMax: 60, externalMin: 30, totalMax: 100, totalMin: 50 , examFee: 150, arrearFee: 100 } as const;
const lab = { category: 'Practical', internalMax: 60, internalMin: 30, externalMax: 40, externalMin: 20, totalMax: 100, totalMin: 50 , examFee: 200, arrearFee: 150 } as const;

/** Batch 2022 is in its final year in the 2026 odd-semester exam: semester 7 (and 8 for the project). */
export const SUBJECTS: readonly SubjectData[] = [
  { branch: 'CSE', semester: 7, serial: 1, code: 'CS7001', name: 'Cloud Computing', type: 'Common', ...theory, lecture: 3, tutorial: 0, practical: 0, credits: 3 },
  { branch: 'CSE', semester: 7, serial: 2, code: 'CS7002', name: 'Machine Learning', type: 'Common', ...theory, lecture: 3, tutorial: 0, practical: 0, credits: 3 },
  { branch: 'CSE', semester: 7, serial: 3, code: 'CS7003', name: 'Cryptography and Network Security', type: 'Optional', ...theory, lecture: 3, tutorial: 0, practical: 0, credits: 3 },
  { branch: 'CSE', semester: 7, serial: 4, code: 'CS7004', name: 'Machine Learning Laboratory', type: 'Common', ...lab, lecture: 0, tutorial: 0, practical: 4, credits: 2 },
  { branch: 'CSE', semester: 8, serial: 1, code: 'CS8001', name: 'Project Work', type: 'Common', ...theory, category: 'Project / viva voce', lecture: 0, tutorial: 0, practical: 20, credits: 10 },
  { branch: 'ECE', semester: 7, serial: 1, code: 'EC7001', name: 'VLSI Design', type: 'Common', ...theory, lecture: 3, tutorial: 0, practical: 0, credits: 3 },
  { branch: 'ECE', semester: 7, serial: 2, code: 'EC7002', name: 'Wireless Communication', type: 'Common', ...theory, lecture: 3, tutorial: 0, practical: 0, credits: 3 },
  { branch: 'ECE', semester: 7, serial: 3, code: 'EC7003', name: 'VLSI Laboratory', type: 'Common', ...lab, lecture: 0, tutorial: 0, practical: 4, credits: 2 },
];

export const subjectsOf = (branch: BranchCode): SubjectData[] => SUBJECTS.filter((s) => s.branch === branch);
