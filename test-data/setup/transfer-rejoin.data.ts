import { BATCH_YEAR } from '../../config';
import { BranchCode } from './programmes-branches.data';
import { STUDENTS, StudentData, admissionNoOf } from './students.data';

/**
 * A transfer or rejoin is kept as permanent history and cannot be deleted from the screen, so this module never adds
 * students. It moves one existing batch-2022 student out and back, and each step is recorded once under a fixed reference.
 */
export const MOVING_STUDENT: StudentData = STUDENTS.find((s) => s.admissionNo === admissionNoOf('CSE', 6))!;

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

/**
 * The semester the moves happen in. They are real-time events of the batch's life, not setup: recording a move sets the
 * student's "semester admitted" to this semester, and the app then leaves the student off every nominal roll before it.
 * So they are recorded only once the batch has reached semester 7 (its cycle is current): the full flow does it at the
 * start of semester 7, after semesters 1 to 6 have been conducted with the student on their rolls.
 */
export const MOVEMENT_SEMESTER = 7;

/** Dated at the start of semester 7 (July 2025), the term after the semester-6 exams of APR/MAY 2025. */
export const MOVEMENTS: readonly MovementData[] = [
  { reference: 'E2E-TR-001', type: 'Transfer', from: 'CSE', to: 'ECE', movedOn: `${BATCH_YEAR + 3}-07-07`, toYear: BATCH_YEAR, semester: MOVEMENT_SEMESTER, remarks: 'Moved to ECE for the elective stream' },
  { reference: 'E2E-TR-002', type: 'Transfer', from: 'ECE', to: 'CSE', movedOn: `${BATCH_YEAR + 3}-07-21`, toYear: BATCH_YEAR, semester: MOVEMENT_SEMESTER, remarks: 'Returned to CSE' },
  // A rejoin is only for a student on a break, so the student is put on a break first (from semester 6).
  { reference: 'E2E-RJ-001', type: 'Rejoin', from: 'CSE', to: 'CSE', movedOn: `${BATCH_YEAR + 3}-08-04`, toYear: BATCH_YEAR, semester: MOVEMENT_SEMESTER, remarks: 'Rejoined after a break' },
];

export const BREAK_FROM_SEMESTER = 6;
