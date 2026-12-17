import { BATCH_YEAR } from '../../config';
import { BATCH2022, type BranchCode } from '../setup/programmes-branches.data';
import { studentsOf } from '../setup/students.data';

/**
 * Student Strength Abstract (RP-01): the students on the SAVED nominal rolls of an exam cycle, one line per branch and
 * batch, counted by gender (apps/server/src/strength-report/strength-report.service.ts `data`).
 *
 * The report counts everyone on the roll, regular or not, so Meena Kumari (22CSE006) still counts in CSE from
 * semester 7 although her transfer and rejoin make her a non-regular student (the regular / non-regular split of
 * CLAUDE.md shows on the roll and the register-number dialog, not here). Arrear papers add no line: an arrear student
 * is on the roll once, with the arrear among their papers. So every end-semester cycle of batch 2022 counts the same.
 */
export interface StrengthLine {
  branch: BranchCode;
  /** The "Degree / Branch" text ends with the branch name (the programme tree's names before it, joined by " › "). */
  branchName: string;
  batchYear: number;
  male: number;
  female: number;
  total: number;
}

export function expectedStrength(branch: BranchCode): StrengthLine {
  const students = studentsOf(branch);
  const male = students.filter((s) => s.gender === 'Male').length;
  const female = students.filter((s) => s.gender === 'Female').length;
  const name = BATCH2022.branches.find((b) => b.shortName === branch)!.name;
  return { branch, branchName: name, batchYear: BATCH_YEAR, male, female, total: male + female };
}

/** Both branches of batch 2022, in the order Programmes & Branches lists them (CSE, then ECE). */
export const EXPECTED_STRENGTH: readonly StrengthLine[] = (['CSE', 'ECE'] as const).map(expectedStrength);

/** The cycle's label in the picker: "2022 · Odd semester · End semester", plus " (current)" for the current one. */
export const strengthCycleLabel = (cycle: { year: number; semester: string; term: string }): string => `${cycle.year} · ${cycle.semester} semester · ${cycle.term}`;

export const STRENGTH_TEXT = {
  noRolls: 'No students are on the nominal rolls of this exam cycle.',
  exportFile: 'student-strength.xlsx',
} as const;
