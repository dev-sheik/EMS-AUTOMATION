import { BATCH_YEAR } from '../../config';
import { BranchCode } from './programmes-branches.data';
import { STUDENTS, StudentData } from './students.data';

/**
 * A transfer or rejoin is kept as permanent history and cannot be deleted from the screen, so this module never adds
 * students. It moves one existing batch-2022 student out and back, and each step is recorded once under a fixed reference.
 */
export const MOVING_STUDENT: StudentData = STUDENTS.find((s) => s.admissionNo === '22CSE006')!;

export interface MovementData {
  /** Order / reference no. A step whose reference is already in the student's history is verified, not repeated. */
  reference: string;
  type: 'Transfer' | 'Rejoin';
  from: BranchCode;
  to: BranchCode;
  /** yyyy-mm-dd */
  movedOn: string;
  toYear: number;
  semester: number;
  remarks: string;
}

export const MOVEMENTS: readonly MovementData[] = [
  { reference: 'E2E-TR-001', type: 'Transfer', from: 'CSE', to: 'ECE', movedOn: '2026-08-10', toYear: BATCH_YEAR, semester: 7, remarks: 'Moved to ECE for the elective stream' },
  { reference: 'E2E-TR-002', type: 'Transfer', from: 'ECE', to: 'CSE', movedOn: '2026-08-24', toYear: BATCH_YEAR, semester: 7, remarks: 'Returned to CSE' },
  // A rejoin is only for a student on a break, so the student is put on a break first (from semester 6).
  { reference: 'E2E-RJ-001', type: 'Rejoin', from: 'CSE', to: 'CSE', movedOn: '2026-09-07', toYear: BATCH_YEAR, semester: 7, remarks: 'Rejoined after a break' },
];

export const BREAK_FROM_SEMESTER = 6;
