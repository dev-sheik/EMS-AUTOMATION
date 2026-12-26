import { BATCH_YEAR } from '../../config';

export interface LevelData {
  code: string;
  name: string;
  shortName: string;
  years: number;
  semesters: number;
  /** Fee label as shown on the form, to amount. */
  fees: Record<string, number>;
}

export interface NodeData {
  code: string;
  name: string;
  shortName: string;
}

/**
 * The level, category and branches every module's automation builds on, entered for batch 2022. Each later batch
 * (EMS_BATCHES) takes the same ones over, under the same regulation.
 */
export const BATCH2022 = {
  year: BATCH_YEAR,
  level: {
    code: 'UG',
    name: 'Under Graduate',
    shortName: 'UG',
    years: 4,
    semesters: 8,
    fees: {
      'Application fee': 100,
      'Theory fee': 150,
      'Additional fee to arrears per paper': 50,
      'Improvement fee': 300,
      // Charged on the exam application form: the grade sheet every semester, and in the final semester the
      // consolidated grade sheet and the university certificates (provisional certificate and degree).
      'Semester marksheet fee': 50,
      'Consolidated marksheet fee': 300,
      'University certificates fee': 500,
    },
  } satisfies LevelData,
  category: { code: 'ENG', name: 'Engineering', shortName: 'B.E' } satisfies NodeData,
  branches: [
    { code: '104', name: 'Computer Science and Engineering', shortName: 'CSE' },
    { code: '106', name: 'Electronics and Communication Engineering', shortName: 'ECE' },
  ] satisfies NodeData[],
} as const;

export type BranchCode = 'CSE' | 'ECE';

/** A branch code must be 3 digits: register numbers are institution code + year + branch code + serial. */
export const BRANCH_CODE: Record<BranchCode, string> = { CSE: BATCH2022.branches[0].code, ECE: BATCH2022.branches[1].code };
